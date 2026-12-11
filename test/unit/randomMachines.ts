/**
 * Random state machines from a seed, for the fuzzer (fuzz.test.ts) and the comparison of the templates
 * (differential.test.ts): behavioral or protocol, some with submachine states (at any depth, and the submachine
 * itself sometimes using a third machine, of either kind), some with their own entry and exit points (run by
 * themselves), with composite states of up to three regions, pseudostates of every kind, forks and joins into some or
 * all regions at any depth, guards, effects, several triggers, deferred events, time events of several durations, do
 * activities (on submachine states too) and local transitions, and exit points and exit references going back into
 * their own state. The machine's top state sometimes has what any composite state can have.
 * Many break the validator's rules: the tests keep the ones it accepts.
 */
import { FsmModel, machineName } from '../../src/model';
import { ModelBuilder } from './harness';

export const EVENTS = ['e0', 'e1', 'e2', 'e3'];
export const CONDITIONS = ['g0', 'g1', 'g2'];
export const ACTIONS = ['a0', 'a1', 'a2', 'a3'];
export const ACTIVITIES = ['w0', 'w1'];
export const TIMES = ['after(10ms)', 'after(20ms)', 'after(1s)'];

/** mulberry32: a small seeded generator. */
export function random(seed: number) {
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
export type Random = ReturnType<typeof random>;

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
export function machine(r: Random, name: string, o: Options): FsmModel {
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
      const regionCount = composite ? (r.chance(0.35) ? (r.chance(0.3) ? 3 : 2) : 1) : 0;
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
  /** The regions enclosing region g, innermost first. */
  const chainOf = (g: RegionInfo): RegionInfo[] => (g.owner ? chain(g.owner) : []);
  /** The regions holding a vertex, innermost first. */
  const chain = (v: string): RegionInfo[] => {
    const out: RegionInfo[] = [];
    for (let g = regionOf.get(v); g; g = g.owner ? regionOf.get(g.owner) : undefined) out.push(g);
    return out;
  };
  /** Whether a and b are in different regions of one state (a transition can't go between them). */
  const across = (a: string, b: string) => chain(a).some((ga) => ga.owner && chain(b).some((gb) => gb.owner === ga.owner && gb !== ga));
  const near = (from: string): string => {
    const region = regionOf.get(from)!;
    if (r.chance(0.25)) {
      const far = allStates.filter((s) => !across(from, s));
      if (far.length) return r.pick(far);
    }
    const choices = region.vertices.filter((v) => !['shallowHistory', 'deepHistory'].includes(typeOf(v)) || r.chance(0.5));
    return r.pick(choices);
  };

  // Entry and exit points of composite states; an exit point may go back into its own state, or to its entry point.
  for (const c of composites) {
    const parent = regionOf.get(c.id)!;
    let ep: string | undefined;
    if (r.chance(0.2)) {
      ep = b.vertex('entryPoint', c.id, { name: `in${++n}` });
      for (const g of c.regions) if (r.chance(0.8)) b.t(ep, r.pick(g.states), effect(0.3));
      const source = r.pick(parent.states.filter((s) => s !== c.id).concat(allStates.filter(() => r.chance(0.1))));
      if (source) b.t(source, ep, { triggers: [r.pick(EVENTS)] });
    }
    if (r.chance(0.2)) {
      const xp = b.vertex('exitPoint', c.id, { name: `out${++n}` });
      const inner = r.pick(c.regions);
      b.t(r.pick(inner.states), xp, { triggers: r.chance(0.7) ? [r.pick(EVENTS)] : [] });
      b.t(xp, ep && r.chance(0.5) ? ep : r.pick(parent.states), effect(0.3));
    }
  }

  // Forks and joins into and out of orthogonal states: some or all of their regions, a state at any depth in each.
  const inside = (g: RegionInfo, state: string): boolean => {
    for (let x: RegionInfo | undefined = g; x?.owner; x = regionOf.get(x.owner)) if (x.owner === state) return true;
    return false;
  };
  /** The states of g, at any depth. */
  const within = (g: RegionInfo) => regions.filter((x) => x === g || chainOf(x).includes(g)).flatMap((x) => x.states);
  /** Two regions or more of c. */
  const some = (c: { regions: RegionInfo[] }) => {
    const list = c.regions.filter(() => r.chance(0.8));
    return list.length >= 2 ? list : c.regions;
  };
  for (const c of composites.filter((x) => x.regions.length >= 2)) {
    const parent = regionOf.get(c.id)!;
    const others = parent.states.filter((s) => s !== c.id);
    if (others.length && r.chance(0.3)) {
      const fork = b.vertex('fork', parent.id);
      b.t(r.pick(others), fork, { triggers: [r.pick(EVENTS)] });
      for (const g of some(c)) b.t(fork, r.pick(r.chance(0.7) ? g.states : within(g)), effect(0.3));
    }
    if (others.length && r.chance(0.3)) {
      const join = b.vertex('join', parent.id);
      for (const g of some(c)) b.t(r.pick(r.chance(0.7) ? g.states : within(g)), join);
      b.t(join, r.pick(others));
    }
  }

  // Local transitions of composite states, to a state they contain, at any depth.
  for (const c of composites) {
    if (!r.chance(c.regions.length > 1 ? 0.6 : 0.4)) continue;
    const targets = regions.filter((g) => inside(g, c.id)).flatMap((g) => g.states);
    b.t(c.id, r.pick(targets), { triggers: [r.pick(EVENTS)], kind: 'local', ...(r.chance(0.3) ? guard() : {}), ...effect(0.3) });
  }

  // The machine's own entry and exit points, for the machines using it as a submachine.
  if (o.points) {
    const ep = b.vertex('entryPoint', 'r_root', { name: 'p_in' });
    b.t(ep, r.pick(root.states), effect(0.3));
    const xp = b.vertex('exitPoint', 'r_root', { name: 'p_out' });
    b.t(r.pick(allStates), xp, { triggers: r.chance(0.6) ? [r.pick(EVENTS)] : [] });
  }

  // Submachine states, in any region, entered by default or through p_in, left through p_out (or back in through p_in)
  // or by their own transitions.
  if (o.submachine) {
    for (const s of allStates) {
      const v = b.model.vertices.find((x) => x.id === s)!;
      if (v.regions?.length || !r.chance(regionOf.get(s) === root ? 0.4 : 0.2)) continue;
      v.submachine = `${o.submachine}.fsm`;
      if (!o.protocol && o.activities && r.chance(0.3)) v.doActivity = `${r.pick(ACTIVITIES)}()`;
      const siblings = regionOf.get(s)!.states;
      const others = siblings.filter((x) => x !== s);
      let entry: string | undefined;
      if (others.length && r.chance(0.6)) {
        entry = b.vertex('connectionPointRef', s, { id: `${s}_in`, ref: 'p_in', pointKind: 'entry' });
        b.t(r.pick(others), entry, { triggers: [r.pick(EVENTS)] });
      }
      if (r.chance(0.7)) {
        const ref = b.vertex('connectionPointRef', s, { id: `${s}_out`, ref: 'p_out', pointKind: 'exit' });
        b.t(ref, entry && r.chance(0.5) ? entry : r.pick(siblings), effect(0.3));
      }
    }
  }

  // Transitions of the states; a second one on the same trigger gets a guard.
  for (const s of allStates) {
    const unguarded = new Set<string>();
    for (let k = r.int(4); k > 0; k--) {
      const trigger = r.pick([...EVENTS, ...EVENTS, r.pick(TIMES), 'all', '', '']);
      // Sometimes a second event.
      const triggers = !trigger ? [] : EVENTS.includes(trigger) && r.chance(0.15) ? [trigger, r.pick(EVENTS.filter((e) => e !== trigger))] : [trigger];
      const keys = triggers.length ? triggers : [''];
      const guarded = keys.some((x) => unguarded.has(x)) || r.chance(0.3);
      if (!guarded) keys.forEach((x) => unguarded.add(x));
      const extra: Record<string, unknown> = { triggers, ...(guarded ? guard() : {}), ...effect(0.3) };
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

  // The machine's top state, sometimes with what any composite state can have.
  if (r.chance(0.5)) topState(b, o, r, allStates, root.states, { effect, guard });
  return b.model;
}

/** Gives the machine's top state a second region, behaviors, and transitions: its own, and some into it. */
function topState(
  b: ModelBuilder,
  o: Options,
  r: Random,
  states: string[],
  direct: string[],
  make: { effect: (p: number) => Record<string, unknown>; guard: () => Record<string, unknown> },
): void {
  const { top } = b;
  if (r.chance(0.3)) {
    top.regions = [{ id: 'r_root', name: 'one' }, { id: 'r_two', name: 'two' }];
    const behaviors = () => (o.protocol ? {} : { entry: `${r.pick(ACTIONS)}()`, exit: `${r.pick(ACTIONS)}()` });
    b.state('U1', 'r_two', behaviors());
    b.state('U2', 'r_two', behaviors());
    b.init('U1', 'r_two');
    b.t('U1', 'U2', { triggers: [r.pick(EVENTS)], ...make.effect(0.5) });
    b.t('U2', 'U1', { triggers: [r.pick(EVENTS)] });
    if (r.chance(0.4)) b.t('U2', b.vertex('final', 'r_two'), { triggers: [r.pick(EVENTS)] });
  }
  if (!o.protocol) {
    if (r.chance(0.4)) top.entry = `${r.pick(ACTIONS)}()`;
    if (r.chance(0.4)) top.exit = `${r.pick(ACTIONS)}()`;
    if (o.activities && r.chance(0.2)) top.doActivity = `${r.pick(ACTIVITIES)}()`;
  } else if (r.chance(0.3)) top.invariant = `${r.pick(CONDITIONS)}()`;
  if (r.chance(0.15)) top.deferrable = [r.pick(EVENTS)];
  /** A transition of the top state, or (from a state inside) into it. */
  const own = (target: string, kind: 'external' | 'local' | 'internal', source = top.id) => {
    const trigger = r.pick([...EVENTS, ...EVENTS, r.pick(TIMES), 'all', '']);
    b.t(source, target, { kind, triggers: trigger ? [trigger] : [], ...(r.chance(0.3) ? make.guard() : {}), ...make.effect(0.4) });
  };
  if (r.chance(0.3)) own(top.id, 'internal');
  if (r.chance(0.3)) own(top.id, 'external');
  if (r.chance(0.2)) own(top.id, 'local');
  if (r.chance(0.3)) own(r.pick(states), r.chance(0.5) ? 'local' : 'external');
  if (r.chance(0.2)) own(top.id, 'external', r.pick(states));
  const points = b.model.vertices.filter((v) => v.parent === top.id);
  for (const p of points) if (r.chance(0.3)) own(p.id, p.type === 'exitPoint' && r.chance(0.5) ? 'local' : 'external');
  if (!o.protocol && r.chance(0.2)) {
    const history = b.vertex(r.chance(0.5) ? 'shallowHistory' : 'deepHistory');
    if (r.chance(0.5)) b.t(history, r.pick(direct));
    own(history, r.chance(0.5) ? 'local' : 'external');
  }
}

/**
 * The machines of a seed: the main one first (sometimes with its own entry and exit points), then the submachine it
 * uses, if any, then the one that submachine uses, if any. A submachine may be of the other kind than its user.
 */
export function machines(seed: number): FsmModel[] {
  const r = random(seed);
  const protocol = r.chance(0.2);
  const points = r.chance(0.2);
  if (!r.chance(0.4)) return [machine(r, `Fuzz${seed}`, { protocol, depth: 2, activities: true, points })];
  const kind = (user: boolean) => (r.chance(0.25) ? !user : user);
  const subProtocol = kind(protocol);
  const inner = r.chance(0.35) ? machine(r, `Inner${seed}`, { protocol: kind(subProtocol), depth: 1, activities: true, points: true }) : undefined;
  const sub = machine(r, `Sub${seed}`, { protocol: subProtocol, depth: 1, activities: true, points: true, submachine: inner && machineName(inner) });
  return [machine(r, `Fuzz${seed}`, { protocol, depth: 2, activities: true, points, submachine: machineName(sub) }), sub, ...(inner ? [inner] : [])];
}

/** The machines main uses as submachines, at every depth, main first. */
export function usedBy(models: FsmModel[]): FsmModel[] {
  const out = [models[0]];
  for (let i = 0; i < out.length; i++)
    for (const v of out[i].vertices) {
      const sub = models.find((x) => v.submachine === `${machineName(x)}.fsm`);
      if (sub && !out.includes(sub)) out.push(sub);
    }
  return out;
}

/** The events of the main machine and of the submachines it uses. */
export function eventsOf(models: FsmModel[]): string[] {
  return [...new Set(usedBy(models).flatMap((x) => x.transitions.flatMap((t) => t.triggers)).filter((e) => EVENTS.includes(e)))];
}

/** The do activities, for activityDone(): a submachine's named by the submachine states leading to it (`R.P.w0`). */
export function activitiesOf(models: FsmModel[]): string[] {
  const own = (x: FsmModel) => [...new Set(x.vertices.flatMap((v) => (v.doActivity ? [v.doActivity.replace('()', '')] : [])))];
  const walk = (x: FsmModel, prefix: string, seen: FsmModel[]): string[] => [
    ...own(x).map((a) => prefix + a),
    ...x.vertices.flatMap((v) => {
      const sub = models.find((m) => v.submachine === `${machineName(m)}.fsm`);
      return sub && !seen.includes(sub) ? walk(sub, `${prefix}${v.name}.`, [...seen, sub]) : [];
    }),
  ];
  return walk(models[0], '', [models[0]]);
}

/** Whether the main machine has its own entry point, p_in, to start it by itself. */
export function hasEntry(models: FsmModel[]): boolean {
  return models[0].vertices.some((v) => v.type === 'entryPoint' && v.name === 'p_in');
}
