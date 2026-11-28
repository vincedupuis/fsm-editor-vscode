/**
 * Random machines against the rule "no run-time surprises": every machine the validator accepts must run without
 * throwing, reporting a constraint violation (a behavioral machine has none to report) or getting stuck in a
 * run-to-completion step. Machines are built from a seed, the ones with errors are dropped, and the others are
 * generated with ts.jinja and driven with random events, timers, ends of do activities and guard values.
 *
 * FSM_FUZZ=<count> runs that many seeds (default 300). A failure names its seed and holds the machine's file.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { FsmModel } from '../../src/model';
import { FakeClock, ModelBuilder, bundled, fileOf, load, run } from './harness';

const EVENTS = ['e0', 'e1', 'e2', 'e3'];
const CONDITIONS = ['g0', 'g1', 'g2'];
const ACTIONS = ['a0', 'a1', 'a2', 'a3'];
const ACTIVITIES = ['w0', 'w1'];
/** Trace calls allowed in one call of the machine before it counts as stuck. */
const STEP_LIMIT = 20_000;
/** Operations run on each machine. */
const OPERATIONS = 60;

/** mulberry32: a small seeded generator. */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: (p: number) => next() < p,
    int: (n: number) => Math.floor(next() * n),
    pick<T>(list: readonly T[]): T {
      return list[Math.floor(next() * list.length)];
    },
  };
}
type Random = ReturnType<typeof random>;

interface RegionInfo {
  id: string;
  owner: string | null;
  depth: number;
  states: string[];
  vertices: string[];
}

/** A random behavioral machine. */
function machine(seed: number): FsmModel {
  const r = random(seed);
  const b = new ModelBuilder(`Fuzz${seed}`);
  const regions: RegionInfo[] = [];
  const regionOf = new Map<string, RegionInfo>();
  const composites: { id: string; regions: RegionInfo[] }[] = [];
  const action = () => `${r.pick(ACTIONS)}()`;
  const guard = (): string => {
    const all = [...regionOf.keys()].filter((v) => b.model.vertices.find((x) => x.id === v)?.type === 'state');
    const call = r.chance(0.2) && all.length ? `in(${r.pick(all)})` : `${r.pick(CONDITIONS)}()`;
    return r.chance(0.3) ? `!${call}` : call;
  };
  let n = 0;

  const fill = (region: RegionInfo) => {
    regions.push(region);
    const count = 1 + r.int(3);
    for (let i = 0; i < count; i++) {
      const name = `S${++n}`;
      const extra: Record<string, unknown> = {};
      if (r.chance(0.3)) extra.entry = action();
      if (r.chance(0.3)) extra.exit = action();
      if (r.chance(0.15)) extra.doActivity = `${r.pick(ACTIVITIES)}()`;
      if (r.chance(0.1)) extra.deferrable = [r.pick(EVENTS)];
      const composite = region.depth < 2 && r.chance(0.3);
      const regionCount = composite ? (r.chance(0.35) ? 2 : 1) : 0;
      b.state(name, region.id, extra, regionCount);
      region.states.push(name);
      region.vertices.push(name);
      regionOf.set(name, region);
      if (composite) {
        const inner = Array.from({ length: regionCount }, (_, k) => ({ id: `${name}_r${k}`, owner: name, depth: region.depth + 1, states: [], vertices: [] }) as RegionInfo);
        composites.push({ id: name, regions: inner });
        inner.forEach(fill);
      }
    }
    const add = (type: 'final' | 'choice' | 'junction' | 'terminate' | 'shallowHistory' | 'deepHistory', p: number) => {
      if (!r.chance(p)) return;
      const id = b.vertex(type, region.id);
      region.vertices.push(id);
      regionOf.set(id, region);
    };
    add('final', 0.35);
    add('choice', 0.2);
    add('junction', 0.15);
    add('terminate', 0.04);
    if (region.owner) add(r.chance(0.5) ? 'shallowHistory' : 'deepHistory', 0.2);
    b.init(r.pick(region.states), region.id);
  };
  fill({ id: 'r_root', owner: null, depth: 0, states: [], vertices: [] });

  const typeOf = (id: string) => b.model.vertices.find((v) => v.id === id)!.type;
  const allStates = regions.flatMap((g) => g.states);
  const near = (from: string): string => {
    const region = regionOf.get(from)!;
    if (r.chance(0.25)) return r.pick(allStates);
    const choices = region.vertices.filter((v) => !['shallowHistory', 'deepHistory'].includes(typeOf(v)) || r.chance(0.5));
    return r.pick(choices);
  };

  // Entry and exit points of composite states.
  for (const c of composites) {
    const parent = regionOf.get(c.id)!;
    if (r.chance(0.2)) {
      const ep = b.vertex('entryPoint', c.id, { name: `in${++n}` });
      for (const g of c.regions) if (r.chance(0.8)) b.t(ep, r.pick(g.states), r.chance(0.3) ? { action: action() } : {});
      const source = r.pick(parent.states.filter((s) => s !== c.id).concat(allStates.filter(() => r.chance(0.1))));
      if (source) b.t(source, ep, { triggers: [r.pick(EVENTS)] });
    }
    if (r.chance(0.2)) {
      const xp = b.vertex('exitPoint', c.id, { name: `out${++n}` });
      const inner = r.pick(c.regions);
      b.t(r.pick(inner.states), xp, { triggers: r.chance(0.7) ? [r.pick(EVENTS)] : [] });
      b.t(xp, r.pick(parent.states), r.chance(0.3) ? { action: action() } : {});
    }
  }

  // Forks and joins into and out of orthogonal states.
  for (const c of composites.filter((x) => x.regions.length === 2)) {
    const parent = regionOf.get(c.id)!;
    const others = parent.states.filter((s) => s !== c.id);
    if (others.length && r.chance(0.3)) {
      const fork = b.vertex('fork', parent.id);
      b.t(r.pick(others), fork, { triggers: [r.pick(EVENTS)] });
      for (const g of c.regions) b.t(fork, r.pick(g.states), r.chance(0.3) ? { action: action() } : {});
    }
    if (others.length && r.chance(0.3)) {
      const join = b.vertex('join', parent.id);
      for (const g of c.regions) b.t(r.pick(g.states), join);
      b.t(join, r.pick(others));
    }
  }

  // Transitions of the states.
  for (const s of allStates) {
    for (let k = r.int(4); k > 0; k--) {
      const trigger = r.pick([...EVENTS, ...EVENTS, 'after(10ms)', 'all', '', '']);
      const extra: Record<string, unknown> = { triggers: trigger ? trigger.split(', ') : [] };
      if (r.chance(0.3)) extra.guard = guard();
      if (r.chance(0.3)) extra.action = action();
      if (trigger && trigger !== 'all' && r.chance(0.1)) {
        b.t(s, s, { ...extra, kind: 'internal' });
        continue;
      }
      b.t(s, near(s), extra);
    }
  }

  // Branches of the choices and junctions, the default transitions of the histories.
  for (const region of regions) {
    for (const v of region.vertices) {
      const type = typeOf(v);
      if (type === 'choice' || type === 'junction') {
        for (let k = 1 + r.int(2); k > 0; k--) b.t(v, near(v), { guard: guard(), ...(r.chance(0.3) ? { action: action() } : {}) });
        if (type === 'choice' || r.chance(0.6)) b.t(v, near(v), { guard: 'else' });
      } else if ((type === 'shallowHistory' || type === 'deepHistory') && r.chance(0.5)) {
        b.t(v, r.pick(region.states));
      }
    }
  }
  return b.model;
}

class Stuck extends Error {}

/** Runs one accepted machine; returns what went wrong, if anything. */
async function drive(model: FsmModel, seed: number): Promise<string | undefined> {
  const classes = await load({ [`${model.name}.fsm`]: model });
  const Machine = classes[model.name];
  const r = random(seed ^ 0x5bd1e995);
  const conditions: Record<string, boolean> = {};
  const log: string[] = [];
  let traces = 0;
  const actions = new Proxy(
    {},
    {
      get: (_, name) => {
        if (typeof name !== 'string' || name === 'then') return undefined;
        if (name === 'onConstraintViolation') return (kind: string, element: string) => log.push(`!${kind}: ${element}`);
        return () => {
          if (CONDITIONS.includes(name)) return !!conditions[name];
          return undefined;
        };
      },
    },
  );
  const clock = new FakeClock();
  const m = new Machine(actions, {
    clock,
    onTrace: () => {
      if (++traces > STEP_LIMIT) throw new Stuck(`more than ${STEP_LIMIT} steps in one call`);
    },
  });
  const events = [...new Set(model.transitions.flatMap((t) => t.triggers).filter((e) => EVENTS.includes(e)))];
  const activities = [...new Set(model.vertices.flatMap((v) => (v.doActivity ? [v.doActivity.replace('()', '')] : [])))];
  const steps: string[] = [];
  const step = (what: string, f: () => void) => {
    steps.push(what);
    traces = 0;
    f();
  };
  try {
    step('start', () => m.start());
    for (let i = 0; i < OPERATIONS && !m.isTerminated && !m.isFinished; i++) {
      const op = r.int(10);
      if (op < 5 && events.length) {
        const e = r.pick(events);
        step(`dispatch ${e}`, () => m.dispatch(e));
      } else if (op < 7) step('fire timers', () => clock.fire());
      else if (op < 8 && activities.length) {
        const a = r.pick(activities);
        step(`activityDone ${a}`, () => m.activityDone(a));
      } else {
        const g = r.pick(CONDITIONS);
        conditions[g] = !conditions[g];
        steps.push(`${g} = ${conditions[g]}`);
      }
      if (log.length) return `${log.join(', ')} after ${steps.join('; ')}`;
    }
  } catch (e) {
    return `${e instanceof Stuck ? 'stuck' : 'threw'}: ${(e as Error).message} after ${steps.join('; ')}`;
  }
  return undefined;
}

it('every machine the validator accepts runs without throwing, violating a constraint or getting stuck', { timeout: 600_000 }, async (t) => {
  const count = Number(process.env.FSM_FUZZ ?? 300);
  const template = bundled('ts');
  const failures: string[] = [];
  let accepted = 0;
  for (let seed = 1; seed <= count; seed++) {
    const model = machine(seed);
    let response;
    try {
      response = await run({ [`${model.name}.fsm`]: model }, template, 'ts.jinja');
    } catch (e) {
      failures.push(`seed ${seed}: validating or generating threw: ${(e as Error).message}\n${fileOf(model)}`);
      continue;
    }
    if (response.exitCode !== 0) continue;
    accepted++;
    const problem = await drive(model, seed);
    if (problem) failures.push(`seed ${seed}: ${problem}\n${fileOf(model)}`);
  }
  t.diagnostic(`${accepted} of ${count} machines accepted by the validator`);
  assert.ok(accepted > 0, 'the validator accepted no machine: the generator needs tuning');
  assert.deepEqual(failures, []);
});
