/**
 * Machines run by both codegen.test.ts (TypeScript) and sml.test.ts (C++), for run-time rules where the two templates
 * must agree (test/uml-semantics.md).
 */
import { FsmModel } from '../../src/model';
import { ModelBuilder } from './harness';

/** A machine that finishes as soon as it starts. */
export function brief(): FsmModel {
  const b = new ModelBuilder('Brief');
  b.init(b.vertex('final'));
  return b.model;
}

/**
 * A composite state and a submachine state, each with a do activity: they complete once their regions (or their
 * submachine, Brief) have finished and their activity has ended.
 */
export function waits(): FsmModel {
  const b = new ModelBuilder('Waits');
  const c = b.state('C', 'r_root', { doActivity: 'work()' }, 1);
  const c1 = b.state('C1', 'C_r0');
  const s = b.state('S', 'r_root', { submachine: 'Brief.fsm', doActivity: 'work2()' });
  const d = b.state('D');
  b.init(c);
  b.init(c1, 'C_r0');
  b.t(c1, b.vertex('final', 'C_r0'), { triggers: ['fin'] });
  b.t(c, d);
  b.t(d, s, { triggers: ['toS'] });
  b.t(s, d);
  return b.model;
}

/** A submachine that terminates. */
export function halter(): FsmModel {
  const b = new ModelBuilder('Halter');
  const x = b.state('X');
  b.init(x);
  b.t(x, b.vertex('terminate'), { triggers: ['k'] });
  return b.model;
}

/** A terminate inside the submachine Halter terminates this machine: its other region doesn't fire. */
export function halts(): FsmModel {
  const b = new ModelBuilder('Halts');
  const p = b.state('P', 'r_root', {}, 2);
  const s = b.state('S', 'P_r0', { submachine: 'Halter.fsm' });
  const bb = b.state('B', 'P_r1', { doActivity: 'spin()' });
  const b2 = b.state('B2', 'P_r1');
  b.init(p);
  b.init(s, 'P_r0');
  b.init(bb, 'P_r1');
  b.t(bb, b2, { triggers: ['k'], action: 'other()' });
  return b.model;
}

/** A submachine with an entry and an exit point. */
export function hop(): FsmModel {
  const b = new ModelBuilder('Hop');
  const w = b.state('W', 'r_root', { entry: 'eW()', exit: 'xW()' });
  const e = b.vertex('entryPoint', 'r_root', { name: 'e' });
  const q = b.vertex('exitPoint', 'r_root', { name: 'q' });
  b.init(w);
  b.t(e, w);
  b.t(w, q, { triggers: ['leave'] });
  return b.model;
}

/**
 * Back into the same state (14.2.4.9): an exit point to the state's own entry point and to the state itself, an exit
 * reference to its own entry reference, and a state to its own entry reference.
 */
export function loopback(): FsmModel {
  const b = new ModelBuilder('Loopback');
  const c = b.state('C', 'r_root', { entry: 'eC()', exit: 'xC()' }, 1);
  const c1 = b.state('C1', 'C_r0', { entry: 'eC1()', exit: 'xC1()' });
  const c2 = b.state('C2', 'C_r0', { entry: 'eC2()', exit: 'xC2()' });
  const ein = b.vertex('entryPoint', c, { name: 'in' });
  const out = b.vertex('exitPoint', c, { name: 'out' });
  const out2 = b.vertex('exitPoint', c, { name: 'out2' });
  const s = b.state('S', 'r_root', { submachine: 'Hop.fsm', entry: 'eS()', exit: 'xS()' });
  b.vertex('connectionPointRef', s, { id: 'S_e', ref: 'e', pointKind: 'entry' });
  b.vertex('connectionPointRef', s, { id: 'S_q', ref: 'q', pointKind: 'exit' });
  b.init(c);
  b.init(c1, 'C_r0');
  b.t(ein, c2);
  b.t(c1, out, { triggers: ['x'] });
  b.t(c1, out2, { triggers: ['y'] });
  b.t(c2, out2, { triggers: ['y'] });
  b.t(out, ein, { action: 'toIn()' });
  b.t(out2, c, { action: 'toC()' });
  b.t(c, s, { triggers: ['s'] });
  b.t('S_q', 'S_e', { action: 'qToE()' });
  b.t(s, 'S_e', { triggers: ['again'] });
  return b.model;
}

/** A local transition from a state with two regions to a state of one: only that region is left and re-entered. */
export function restart(): FsmModel {
  const b = new ModelBuilder('Restart');
  const p = b.state('Player', 'r_root', { entry: 'eP()', exit: 'xP()' }, 2);
  const s1 = b.state('Song1', 'Player_r0', { entry: 'eSong1()', exit: 'xSong1()' });
  const s2 = b.state('Song2', 'Player_r0', { entry: 'eSong2()', exit: 'xSong2()' });
  const quiet = b.state('Quiet', 'Player_r1', { entry: 'eQuiet()', exit: 'xQuiet()' });
  const loud = b.state('Loud', 'Player_r1', { entry: 'eLoud()', exit: 'xLoud()' });
  b.init(p);
  b.init(s1, 'Player_r0');
  b.init(quiet, 'Player_r1');
  b.t(s1, s2, { triggers: ['next'] });
  b.t(quiet, loud, { triggers: ['up'] });
  b.t(p, s1, { triggers: ['restart'], kind: 'local' });
  return b.model;
}

/** An event that one region defers and another takes: taken, and not kept for the deferring region. */
export function shared(): FsmModel {
  const b = new ModelBuilder('Shared');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0', { deferrable: ['e'] });
  const a2 = b.state('A2', 'P_r0');
  const a3 = b.state('A3', 'P_r0');
  const bb = b.state('B', 'P_r1');
  const b2 = b.state('B2', 'P_r1');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(bb, 'P_r1');
  b.t(a, a2, { triggers: ['n'] });
  b.t(a2, a3, { triggers: ['e'], action: 'takenA()' });
  b.t(bb, b2, { triggers: ['e'], action: 'takenB()' });
  return b.model;
}

/** An internal transition of a state and a transition of its substate on the same event: only the substate's fires. */
export function inner(): FsmModel {
  const b = new ModelBuilder('Inner');
  const o = b.state('O', 'r_root', {}, 1);
  const a = b.state('A', 'O_r0');
  const a2 = b.state('A2', 'O_r0');
  b.init(o);
  b.init(a, 'O_r0');
  b.t(o, o, { triggers: ['e'], kind: 'internal', action: 'outer()' });
  b.t(a, a2, { triggers: ['e'], action: 'inner()' });
  return b.model;
}

/** A machine run by itself, through its entry point and out of its exit point. */
export function alone(): FsmModel {
  const b = new ModelBuilder('Alone');
  const a = b.state('A', 'r_root', { exit: 'xA()' });
  const ein = b.vertex('entryPoint', 'r_root', { name: 'in' });
  const out = b.vertex('exitPoint', 'r_root', { name: 'out' });
  b.t(ein, a, { action: 'viaIn()' });
  b.t(a, out, { triggers: ['quit'] });
  return b.model;
}

/** A protocol machine with two regions: an event is a violation only when no region takes it. */
export function contract(): FsmModel {
  const b = new ModelBuilder('Contract', 'protocol');
  b.model.context = 'Thing';
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const a2 = b.state('A2', 'P_r0');
  const bb = b.state('B', 'P_r1');
  const b2 = b.state('B2', 'P_r1');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(bb, 'P_r1');
  b.t(a, a2, { triggers: ['e'] });
  b.t(bb, b2, { triggers: ['f'] });
  b.t(b2, bb, { triggers: ['e'] });
  return b.model;
}

/** A behavioral machine, used by the protocol machine Mixed. */
export function acts(): FsmModel {
  const b = new ModelBuilder('Acts');
  const x = b.state('X', 'r_root', { entry: 'doIt()' });
  const y = b.state('Y');
  b.init(x);
  b.t(x, y, { triggers: ['go'], action: 'act()' });
  return b.model;
}

/** A protocol machine with a behavioral submachine: the submachine keeps its own kind's rules. */
export function mixed(): FsmModel {
  const b = new ModelBuilder('Mixed', 'protocol');
  b.model.context = 'Mixer';
  const s = b.state('S', 'r_root', { submachine: 'Acts.fsm' });
  b.init(s);
  return b.model;
}

/**
 * One event in two regions of P, one transition leaving P and the other staying in its region: on e, A leaves P and
 * re-enters it while C stays in its region; on f, A stays in its region (A to A) while C leaves P. The one staying
 * fires first, then the one leaving P, whatever their region order.
 */
export function clash(): FsmModel {
  const b = new ModelBuilder('Clash');
  const p = b.state('P', 'r_root', { entry: 'eP()', exit: 'xP()' }, 2);
  const out = b.state('Out');
  const a = b.state('A', 'P_r0', { exit: 'xA()' });
  const c = b.state('C', 'P_r1', { exit: 'xC()' });
  const c2 = b.state('C2', 'P_r1');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(c, 'P_r1');
  b.t(a, p, { triggers: ['e'], action: 'again()' });
  b.t(c, c2, { triggers: ['e'], guard: 'ok()', action: 'stay()' });
  b.t(a, a, { triggers: ['f'], action: 'self()' });
  b.t(c, out, { triggers: ['f'], guard: 'ok()', action: 'leave()' });
  b.t(out, p, { triggers: ['back'] });
  return b.model;
}

/** One event in two regions of P, region 0's transition leaving its own composite state Q: region order still. */
export function ordered(): FsmModel {
  const b = new ModelBuilder('Ordered');
  const p = b.state('P', 'r_root', {}, 2);
  const q = b.state('Q', 'P_r0', { entry: 'eQ()', exit: 'xQ()' }, 1);
  const q1 = b.state('Q1', 'Q_r0');
  const bb = b.state('B', 'P_r1', { exit: 'xB()' });
  const b2 = b.state('B2', 'P_r1');
  b.init(p);
  b.init(q, 'P_r0');
  b.init(q1, 'Q_r0');
  b.init(bb, 'P_r1');
  b.t(q1, q, { triggers: ['e'], action: 'q()' });
  b.t(bb, b2, { triggers: ['e'], action: 'b()' });
  return b.model;
}

/** A submachine whose transition has a guard, for Picker. */
export function chooser(): FsmModel {
  const b = new ModelBuilder('Chooser');
  const x = b.state('X');
  b.init(x);
  b.t(x, b.state('Y'), { triggers: ['e'], guard: 'g()', action: 'subAct()' });
  return b.model;
}

/** One event in two regions, the second a submachine state (Chooser): every guard first, then region order. */
export function picker(): FsmModel {
  const b = new ModelBuilder('Picker');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const s = b.state('S', 'P_r1', { submachine: 'Chooser.fsm' });
  b.init(p);
  b.init(a, 'P_r0');
  b.init(s, 'P_r1');
  b.t(a, b.state('A2', 'P_r0'), { triggers: ['e'], action: 'act()' });
  return b.model;
}

/** A local transition of P into one of its regions, and an internal transition of a substate in another, on e. */
export function underneath(): FsmModel {
  const b = new ModelBuilder('Underneath');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const b1 = b.state('B1', 'P_r1', { exit: 'xB1()' });
  const b2 = b.state('B2', 'P_r1', { entry: 'eB2()' });
  b.init(p);
  b.init(a, 'P_r0');
  b.init(b1, 'P_r1');
  b.t(a, a, { triggers: ['e'], kind: 'internal', action: 'inA()' });
  b.t(p, b2, { triggers: ['e', 'k'], kind: 'local', action: 'loc()' });
  return b.model;
}

/** A transition of P leaving it and a local transition of P into one of its regions, on e: the first enabled fires. */
export function sharer(): FsmModel {
  const b = new ModelBuilder('Sharer');
  const p = b.state('P', 'r_root', { exit: 'xP()' }, 2);
  const out = b.state('Out', 'r_root', { entry: 'eOut()' });
  const a = b.state('A', 'P_r0', { exit: 'xA()' });
  const b1 = b.state('B1', 'P_r1', { exit: 'xB1()' });
  const b2 = b.state('B2', 'P_r1', { entry: 'eB2()' });
  b.init(p);
  b.init(a, 'P_r0');
  b.init(b1, 'P_r1');
  b.t(p, out, { triggers: ['e'], guard: 'g()', action: 'leave()' });
  b.t(p, b2, { triggers: ['e'], kind: 'local', action: 'loc()' });
  b.t(out, p, { triggers: ['back'] });
  return b.model;
}

/**
 * One event in two regions of P2: X's transition leaves P2; in the other region, A's leaves only P1, a state inside
 * P2. The one leaving less fires first.
 */
export function nestedLeave(): FsmModel {
  const b = new ModelBuilder('NestedLeave');
  const p2 = b.state('P2', 'r_root', { exit: 'xP2()' }, 2);
  const x = b.state('X', 'P2_r0', { exit: 'xX()' });
  const p1 = b.state('P1', 'P2_r1', { exit: 'xP1()' }, 2);
  const a = b.state('A', 'P1_r0', { exit: 'xA()' });
  const bb = b.state('B', 'P1_r1', { exit: 'xB()' });
  const out1 = b.state('Out1', 'P2_r1', { entry: 'eOut1()' });
  const out2 = b.state('Out2', 'r_root', { entry: 'eOut2()' });
  b.init(p2);
  b.init(x, 'P2_r0');
  b.init(p1, 'P2_r1');
  b.init(a, 'P1_r0');
  b.init(bb, 'P1_r1');
  b.t(x, out2, { triggers: ['e'], action: 'x()' });
  b.t(a, out1, { triggers: ['e'], action: 'a()' });
  return b.model;
}

/** C's local transition to itself on `reset`: its `regions` regions start again, without C's exit and entry. */
export function localSelf(regions: number): FsmModel {
  const b = new ModelBuilder(`LocalSelf${regions}`);
  const c = b.state('C', 'r_root', { entry: 'eC()', exit: 'xC()' }, regions);
  b.init(c);
  for (let i = 0; i < regions; i++) {
    const s1 = b.state(`S${i}a`, `C_r${i}`, { entry: `e${i}a()`, exit: `x${i}a()` });
    const s2 = b.state(`S${i}b`, `C_r${i}`, { exit: `x${i}b()` });
    b.init(s1, `C_r${i}`);
    b.t(s1, s2, { triggers: ['next'] });
  }
  b.t(c, c, { kind: 'local', triggers: ['reset'], action: 'r()' });
  return b.model;
}

/**
 * C's entry points: `in` leads to C's own border (its region starts by default, after the effect), `skip` to C's exit
 * point `out` (C is entered and left at once).
 */
export function ownBorder(): FsmModel {
  const b = new ModelBuilder('OwnBorder');
  const off = b.state('Off', 'r_root', { entry: 'eOff()', exit: 'xOff()' });
  const c = b.state('C', 'r_root', { entry: 'eC()', exit: 'xC()' }, 1);
  const a = b.state('A', 'C_r0', { entry: 'eA()', exit: 'xA()' });
  const inPoint = b.vertex('entryPoint', c, { name: 'in' });
  const skip = b.vertex('entryPoint', c, { name: 'skip' });
  const out = b.vertex('exitPoint', c, { name: 'out' });
  b.init(off);
  b.init(a, 'C_r0');
  b.t(off, inPoint, { triggers: ['on'] });
  b.t(off, skip, { triggers: ['skip'] });
  b.t(inPoint, c, { action: 'start()' });
  b.t(skip, out, { action: 'pass()' });
  b.t(out, off);
  b.t(c, off, { triggers: ['off'] });
  return b.model;
}

/**
 * A machine whose top state has behaviors and transitions of its own: internal (ping), external to itself (reset) and
 * to a history (back), local to a state inside (jump), a completion transition (guarded: it finishes otherwise), an
 * event it defers (later), and a transition from inside to its entry point (again).
 */
export function topped(): FsmModel {
  const b = new ModelBuilder('Topped');
  Object.assign(b.top, { entry: 'eTop()', exit: 'xTop()', deferrable: ['later'] });
  const a = b.state('A', 'r_root', { entry: 'eA()', exit: 'xA()' });
  const bb = b.state('B', 'r_root', { entry: 'eB()', exit: 'xB()' });
  const entry = b.vertex('entryPoint', 'r_root', { name: 'in' });
  b.init(a);
  b.t(entry, bb);
  b.t(a, bb, { triggers: ['next'] });
  b.t(bb, bb, { kind: 'internal', triggers: ['later'], action: 'late()' });
  b.t(bb, entry, { triggers: ['again'], action: 'way()' });
  b.t(bb, b.vertex('final'), { triggers: ['done'] });
  b.t('top', 'top', { kind: 'internal', triggers: ['ping'], action: 'pong()' });
  b.t('top', 'top', { triggers: ['reset'], action: 'anew()' });
  b.t('top', b.vertex('shallowHistory'), { triggers: ['back'] });
  b.t('top', bb, { kind: 'local', triggers: ['jump'], action: 'leap()' });
  b.t('top', a, { guard: 'more()', action: 'loop()' });
  return b.model;
}

/** A machine using Topped as a submachine, entered by default and through its entry point. */
export function toppedHost(): FsmModel {
  const b = new ModelBuilder('ToppedHost');
  const idle = b.state('Idle');
  const s = b.state('S', 'r_root', { submachine: 'Topped.fsm', entry: 'eS()', exit: 'xS()' });
  b.init(idle);
  b.t(idle, s, { triggers: ['go'] });
  b.t(idle, b.vertex('connectionPointRef', s, { ref: 'in', pointKind: 'entry' }), { triggers: ['goIn'] });
  b.t(s, idle, { triggers: ['leave'] });
  b.t(s, idle, { action: 'over()' });
  return b.model;
}
