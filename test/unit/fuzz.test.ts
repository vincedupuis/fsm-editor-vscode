/**
 * Random machines against the rule "no run-time surprises": every machine the validator accepts must run without
 * throwing or getting stuck in a run-to-completion step, and a behavioral machine without reporting a constraint
 * violation (it has none to report; a protocol machine reports the events it doesn't allow, as it should). Machines are
 * built from a seed, behavioral or protocol, some with submachine states using a second machine; the ones with errors
 * are dropped, and the others are generated with ts.jinja and driven with random events, timers, ends of do
 * activities and guard values.
 *
 * FSM_FUZZ=<count> runs that many seeds (default 300). A failure names its seed and holds the machines' files.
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

interface Options {
  protocol: boolean;
  /** The depth of composite states. */
  depth: number;
  /** Do activities. */
  activities: boolean;
  /** The machine's own entry and exit points, `p_in` and `p_out`. */
  points: boolean;
  /** A machine whose points are `p_in` and `p_out`, for submachine states. */
  submachine?: string;
}

/** A random machine. */
function machine(r: Random, name: string, o: Options): FsmModel {
  const b = new ModelBuilder(name, o.protocol ? 'protocol' : 'behavioral');
  if (o.protocol) b.model.context = 'Ctx';
  const regions: RegionInfo[] = [];
  const regionOf = new Map<string, RegionInfo>();
  const composites: { id: string; regions: RegionInfo[] }[] = [];
  const action = () => `${r.pick(ACTIONS)}()`;
  /** A transition's effect: none in a protocol machine. */
  const effect = (p: number): Record<string, unknown> => (!o.protocol && r.chance(p) ? { action: action() } : {});
  const condition = (): string => {
    const all = [...regionOf.keys()].filter((v) => b.model.vertices.find((x) => x.id === v)?.type === 'state');
    const call = r.chance(0.2) && all.length ? `in(${r.pick(all)})` : `${r.pick(CONDITIONS)}()`;
    return r.chance(0.3) ? `!${call}` : call;
  };
  /** A guard, or a precondition in a protocol machine. */
  const guard = (text = condition()): Record<string, unknown> => (o.protocol ? { precondition: text } : { guard: text });
  let n = 0;

  const fill = (region: RegionInfo) => {
    regions.push(region);
    const count = 1 + r.int(3);
    for (let i = 0; i < count; i++) {
      const state = `S${++n}`;
      const extra: Record<string, unknown> = {};
      if (!o.protocol) {
        if (r.chance(0.3)) extra.entry = action();
        if (r.chance(0.3)) extra.exit = action();
        if (o.activities && r.chance(0.15)) extra.doActivity = `${r.pick(ACTIVITIES)}()`;
      } else if (r.chance(0.15)) extra.invariant = condition();
      if (r.chance(0.1)) extra.deferrable = [r.pick(EVENTS)];
      const composite = region.depth < o.depth && r.chance(0.3);
      const regionCount = composite ? (r.chance(0.35) ? 2 : 1) : 0;
      b.state(state, region.id, extra, regionCount);
      region.states.push(state);
      region.vertices.push(state);
      regionOf.set(state, region);
      if (composite) {
        const inner = Array.from({ length: regionCount }, (_, k) => ({ id: `${state}_r${k}`, owner: state, depth: region.depth + 1, states: [], vertices: [] }) as RegionInfo);
        composites.push({ id: state, regions: inner });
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
    if (region.owner && !o.protocol) add(r.chance(0.5) ? 'shallowHistory' : 'deepHistory', 0.2);
    b.init(r.pick(region.states), region.id);
  };
  const root: RegionInfo = { id: 'r_root', owner: null, depth: 0, states: [], vertices: [] };
  fill(root);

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
      for (const g of c.regions) if (r.chance(0.8)) b.t(ep, r.pick(g.states), effect(0.3));
      const source = r.pick(parent.states.filter((s) => s !== c.id).concat(allStates.filter(() => r.chance(0.1))));
      if (source) b.t(source, ep, { triggers: [r.pick(EVENTS)] });
    }
    if (r.chance(0.2)) {
      const xp = b.vertex('exitPoint', c.id, { name: `out${++n}` });
      const inner = r.pick(c.regions);
      b.t(r.pick(inner.states), xp, { triggers: r.chance(0.7) ? [r.pick(EVENTS)] : [] });
      b.t(xp, r.pick(parent.states), effect(0.3));
    }
  }

  // Forks and joins into and out of orthogonal states.
  for (const c of composites.filter((x) => x.regions.length === 2)) {
    const parent = regionOf.get(c.id)!;
    const others = parent.states.filter((s) => s !== c.id);
    if (others.length && r.chance(0.3)) {
      const fork = b.vertex('fork', parent.id);
      b.t(r.pick(others), fork, { triggers: [r.pick(EVENTS)] });
      for (const g of c.regions) b.t(fork, r.pick(g.states), effect(0.3));
    }
    if (others.length && r.chance(0.3)) {
      const join = b.vertex('join', parent.id);
      for (const g of c.regions) b.t(r.pick(g.states), join);
      b.t(join, r.pick(others));
    }
  }

  // The machine's own entry and exit points, for the machines using it as a submachine.
  if (o.points) {
    const ep = b.vertex('entryPoint', 'r_root', { name: 'p_in' });
    b.t(ep, r.pick(root.states), effect(0.3));
    const xp = b.vertex('exitPoint', 'r_root', { name: 'p_out' });
    b.t(r.pick(allStates), xp, { triggers: r.chance(0.6) ? [r.pick(EVENTS)] : [] });
  }

  // Submachine states, entered by default or through p_in, left through p_out or by their own transitions.
  if (o.submachine) {
    for (const s of root.states) {
      const v = b.model.vertices.find((x) => x.id === s)!;
      if (v.regions?.length || v.doActivity || !r.chance(0.4)) continue;
      v.submachine = `${o.submachine}.fsm`;
      const others = root.states.filter((x) => x !== s);
      if (others.length && r.chance(0.6)) {
        const ref = b.vertex('connectionPointRef', s, { id: `${s}_in`, ref: 'p_in', pointKind: 'entry' });
        b.t(r.pick(others), ref, { triggers: [r.pick(EVENTS)] });
      }
      if (r.chance(0.7)) {
        const ref = b.vertex('connectionPointRef', s, { id: `${s}_out`, ref: 'p_out', pointKind: 'exit' });
        b.t(ref, r.pick(root.states), effect(0.3));
      }
    }
  }

  // Transitions of the states.
  for (const s of allStates) {
    for (let k = r.int(4); k > 0; k--) {
      const trigger = r.pick([...EVENTS, ...EVENTS, 'after(10ms)', 'all', '', '']);
      const extra: Record<string, unknown> = { triggers: trigger ? [trigger] : [], ...(r.chance(0.3) ? guard() : {}), ...effect(0.3) };
      if (o.protocol && r.chance(0.2)) extra.postcondition = condition();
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
        for (let k = 1 + r.int(2); k > 0; k--) b.t(v, near(v), { ...guard(), ...effect(0.3) });
        if (type === 'choice' || r.chance(0.6)) b.t(v, near(v), guard('else'));
      } else if ((type === 'shallowHistory' || type === 'deepHistory') && r.chance(0.5)) {
        b.t(v, r.pick(region.states));
      }
    }
  }
  return b.model;
}

/** The machines of a seed: the main one first. */
function machines(seed: number): FsmModel[] {
  const r = random(seed);
  const protocol = r.chance(0.2);
  if (protocol || !r.chance(0.3)) return [machine(r, `Fuzz${seed}`, { protocol, depth: 2, activities: true, points: false })];
  const sub = machine(r, `Sub${seed}`, { protocol: false, depth: 1, activities: true, points: true });
  return [machine(r, `Fuzz${seed}`, { protocol: false, depth: 2, activities: true, points: false, submachine: sub.name }), sub];
}

class Stuck extends Error {}

/** Runs the accepted machines; returns what went wrong, if anything. */
async function drive(models: FsmModel[], seed: number): Promise<string | undefined> {
  const main = models[0];
  const classes = await load(Object.fromEntries(models.map((m) => [`${m.name}.fsm`, m])));
  const Machine = classes[main.name];
  const r = random(seed ^ 0x5bd1e995);
  const conditions: Record<string, boolean> = {};
  const log: string[] = [];
  let traces = 0;
  const actions: any = new Proxy(
    {},
    {
      get: (_, name) => {
        if (typeof name !== 'string' || name === 'then') return undefined;
        // A submachine state's actions are the same recorder.
        if (name === 'submachines') return new Proxy({}, { get: () => actions });
        if (name === 'onConstraintViolation') return (kind: string, element: string) => log.push(`!${kind}: ${element}`);
        return () => (CONDITIONS.includes(name) ? !!conditions[name] : undefined);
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
  const events = [...new Set(models.flatMap((x) => x.transitions.flatMap((t) => t.triggers)).filter((e) => EVENTS.includes(e)))];
  const own = (x: FsmModel) => [...new Set(x.vertices.flatMap((v) => (v.doActivity ? [v.doActivity.replace('()', '')] : [])))];
  // A submachine's, named by the submachine state leading to it.
  const activities = [
    ...own(main),
    ...main.vertices.flatMap((v) => {
      const sub = models.find((x) => v.submachine === `${x.name}.fsm`);
      return sub ? own(sub).map((a) => `${v.name}.${a}`) : [];
    }),
  ];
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
      if (log.length && main.kind === 'behavioral') return `${log.join(', ')} after ${steps.join('; ')}`;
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
  const accepted = { behavioral: 0, protocol: 0, submachines: 0 };
  for (let seed = 1; seed <= count; seed++) {
    const models = machines(seed);
    const files = () => models.map((m) => fileOf(m)).join('\n');
    let response;
    try {
      response = await run(Object.fromEntries(models.map((m) => [`${m.name}.fsm`, m])), template, 'ts.jinja');
    } catch (e) {
      failures.push(`seed ${seed}: validating or generating threw: ${(e as Error).message}\n${files()}`);
      continue;
    }
    if (response.exitCode !== 0) continue;
    accepted[models.length > 1 ? 'submachines' : models[0].kind]++;
    const problem = await drive(models, seed);
    if (problem) failures.push(`seed ${seed}: ${problem}\n${files()}`);
  }
  t.diagnostic(`of ${count} seeds, accepted by the validator: ${accepted.behavioral} behavioral, ${accepted.protocol} protocol, ${accepted.submachines} with submachines`);
  for (const [kind, n] of Object.entries(accepted)) assert.ok(n > 0, `the validator accepted no machine (${kind}): the generator needs tuning`);
  assert.deepEqual(failures, []);
});
