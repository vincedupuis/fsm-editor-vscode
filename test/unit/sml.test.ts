// The Boost.SML template (common/templates/sml.jinja): the C++ it generates for the
// examples and for a model of every feature is compiled and run against the same
// scenarios as the TypeScript template in codegen.test.ts.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FsmModel, machineName } from '../../src/model';
import { Case, build, generateSml, play, toolchain } from './cpp';
import { ModelBuilder, root } from './harness';
import { acts, alone, brief, chooser, clash, contract, halter, halts, hop, inner, localSelf, loopback, mixed, nestedLeave, ordered, ownBorder, picker, restart, shared, sharer, topped, toppedHost, underneath, waits } from './semanticsMachines';

const example = (name: string) => readFileSync(join(root, 'examples', name), 'utf8');

// ------------------------------------------------------------------ models

function forks(): FsmModel {
  const b = new ModelBuilder('Forks');
  const idle = b.state('Idle');
  b.state('P', 'r_root', { entry: 'enterP()', exit: 'exitP()' }, 2);
  const a1 = b.state('A1', 'P_r0');
  const a2 = b.state('A2', 'P_r0', { entry: 'a2()' });
  const b1 = b.state('B1', 'P_r1');
  const b2 = b.state('B2', 'P_r1', { entry: 'b2()' });
  const done = b.state('Done', 'r_root', { entry: 'done()' });
  const fork = b.vertex('fork');
  const join = b.vertex('join');
  b.init(idle);
  b.t(idle, fork, { triggers: ['go'] });
  b.t(fork, a1, { action: 'toA()' });
  b.t(fork, b1, { action: 'toB()' });
  b.t(a1, a2, { triggers: ['a'] });
  b.t(b1, b2, { triggers: ['b'] });
  b.t(a2, join);
  b.t(b2, join);
  b.t(join, done);
  return b.model;
}

function priority(): FsmModel {
  const b = new ModelBuilder('Priority');
  const p = b.state('P', 'r_root', {}, 2);
  const x = b.state('X', 'P_r0');
  const x2 = b.state('X2', 'P_r0');
  const y = b.state('Y', 'P_r1');
  const y2 = b.state('Y2', 'P_r1');
  const out = b.state('Out');
  b.init(p);
  b.init(x, 'P_r0');
  b.init(y, 'P_r1');
  b.t(p, out, { triggers: ['e'] });
  b.t(x, x2, { triggers: ['e'], action: 'fx()' });
  b.t(y, y2, { triggers: ['e'], action: 'fy()' });
  b.t(x2, out, { triggers: ['f'] });
  return b.model;
}

function defer(): FsmModel {
  const b = new ModelBuilder('Defer');
  const busy = b.state('Busy', 'r_root', { deferrable: ['req'] });
  const idle = b.state('Idle');
  const handling = b.state('Handling', 'r_root', { entry: 'handle()' });
  b.init(busy);
  b.t(busy, idle, { triggers: ['done'] });
  b.t(idle, handling, { triggers: ['req'] });
  return b.model;
}

/** Deferred events wait for completion events: UML processes these first. */
function deferCompletion(): FsmModel {
  const b = new ModelBuilder('DeferCompletion');
  const s = b.state('S', 'r_root', { deferrable: ['e'] });
  const u = b.state('U');
  const v = b.state('V');
  b.init(s);
  b.t(s, u, { triggers: ['f'] });
  b.t(u, v);
  b.t(u, u, { triggers: ['e'], kind: 'internal', action: 'tooEarly()' });
  b.t(v, v, { triggers: ['e'], kind: 'internal', action: 'handled()' });
  return b.model;
}

function junctions(): FsmModel {
  const b = new ModelBuilder('Junctions');
  const s = b.state('S', 'r_root', { exit: 'leaveS()' });
  const x = b.state('X');
  const y = b.state('Y');
  const j = b.vertex('junction');
  b.init(s);
  b.t(s, j, { triggers: ['e'], guard: 'g()' });
  b.t(j, x, { guard: 'c()' });
  b.t(j, y, { guard: 'else', action: 'toY()' });
  return b.model;
}

function local(): FsmModel {
  const b = new ModelBuilder('Local');
  const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
  const c1 = b.state('C1', 'C_r0', { exit: 'exitC1()' });
  b.state('C2', 'C_r0', { entry: 'enterC2()' });
  b.init(c);
  b.init(c1, 'C_r0');
  b.t(c, 'C2', { triggers: ['local'], kind: 'local' });
  b.t(c, c1, { triggers: ['external'] });
  return b.model;
}

function history(kind: 'shallowHistory' | 'deepHistory'): FsmModel {
  const b = new ModelBuilder(kind === 'deepHistory' ? 'DeepHistory' : 'ShallowHistory');
  const c = b.state('C', 'r_root', {}, 1);
  const d = b.state('D', 'C_r0', {}, 1);
  const d1 = b.state('D1', 'D_r0');
  const d2 = b.state('D2', 'D_r0');
  const out = b.state('Out');
  const h = b.vertex(kind, 'C_r0');
  b.init(c);
  b.init(d, 'C_r0');
  b.init(d1, 'D_r0');
  b.t(d1, d2, { triggers: ['next'] });
  b.t(c, out, { triggers: ['leave'] });
  b.t(out, h, { triggers: ['back'] });
  return b.model;
}

function points(): FsmModel {
  const b = new ModelBuilder('Points');
  const a = b.state('A');
  const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
  const inner = b.state('Inner', 'C_r0', { entry: 'inner()' });
  const other = b.state('Other', 'C_r0');
  const after = b.state('After');
  const ep = b.vertex('entryPoint', c, { name: 'in' });
  const xp = b.vertex('exitPoint', c, { name: 'out' });
  b.init(a);
  b.init(other, 'C_r0');
  b.t(a, ep, { triggers: ['go'] });
  b.t(ep, inner, { action: 'viaIn()' });
  b.t(inner, xp, { triggers: ['quit'], action: 'viaQuit()' });
  b.t(xp, after, { action: 'viaOut()' });
  return b.model;
}

/** Transitions straight into and out of nested states, across two levels. */
function nested(): FsmModel {
  const b = new ModelBuilder('Nested');
  const a = b.state('A', 'r_root', { exit: 'exitA()' });
  const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
  const d = b.state('D', 'C_r0', { entry: 'enterD()', exit: 'exitD()' }, 1);
  const c0 = b.state('C0', 'C_r0');
  b.state('D0', 'D_r0');
  const deep = b.state('Deep', 'D_r0', { entry: 'enterDeep()', exit: 'exitDeep()' });
  b.init(a);
  b.init(c0, 'C_r0');
  b.init('D0', 'D_r0');
  void d;
  b.t(a, deep, { triggers: ['dive'], action: 'diving()' });
  b.t(deep, a, { triggers: ['surface'], action: 'surfacing()' });
  b.t(deep, c0, { triggers: ['up'], action: 'up()' });
  return b.model;
}

function self(): FsmModel {
  const b = new ModelBuilder('Self');
  const s = b.state('S', 'r_root', { entry: 'in()', exit: 'out()' });
  b.init(s);
  b.t(s, s, { triggers: ['self'], action: 'fx()' });
  b.t(s, s, { triggers: ['internal'], kind: 'internal', action: 'fx()' });
  return b.model;
}

function term(): FsmModel {
  const b = new ModelBuilder('Term');
  const s = b.state('S', 'r_root', { exit: 'leaveS()' });
  const t = b.vertex('terminate');
  b.init(s);
  b.t(s, t, { triggers: ['kill'] });
  b.t(s, s, { triggers: ['ping'], kind: 'internal', action: 'pong()' });
  return b.model;
}

function work(): FsmModel {
  const b = new ModelBuilder('Work');
  const w = b.state('Working', 'r_root', { doActivity: 'crunch()' });
  const d = b.state('Done');
  b.init(w);
  b.t(w, d);
  return b.model;
}

function door(): FsmModel {
  const b = new ModelBuilder('Door', 'protocol');
  b.model.context = 'DoorController';
  const closed = b.state('Closed', 'r_root', { invariant: 'isClosed()' });
  const open = b.state('Open');
  b.init(closed);
  b.t(closed, open, { triggers: ['open'], precondition: 'isUnlocked()', postcondition: 'isOpen()' });
  b.t(open, closed, { triggers: ['close'] });
  return b.model;
}

/** C++ keywords as names, a guarded completion transition, timers, final states. */
function keywords(): FsmModel {
  const b = new ModelBuilder('Keywords');
  const s = b.state('default', 'r_root', { entry: 'delete()', exit: 'new()' });
  const t = b.state('Wait');
  const f = b.vertex('final');
  b.init(s);
  b.t(s, t, { guard: 'ready()' }); // completion: lost when not ready
  b.t(s, t, { triggers: ['union'] });
  b.t(t, f, { triggers: ['after(1.5s)'], action: 'class()' });
  return b.model;
}

/** Exits across two levels with effects in between: S in C2 in C1, through C2's exit point to C1's exit point. */
function hops(): FsmModel {
  const b = new ModelBuilder('Hops');
  const c1 = b.state('C1', 'r_root', { entry: 'enterC1()', exit: 'exitC1()' }, 1);
  const c2 = b.state('C2', 'C1_r0', { entry: 'enterC2()', exit: 'exitC2()' }, 1);
  const s = b.state('S', 'C2_r0', { exit: 'exitS()' });
  const t = b.state('T', 'r_root', { entry: 'enterT()' });
  const x2 = b.vertex('exitPoint', c2, { name: 'x2' });
  const x1 = b.vertex('exitPoint', c1, { name: 'x1' });
  b.init(c1);
  b.init(c2, 'C1_r0');
  b.init(s, 'C2_r0');
  b.t(s, x2, { triggers: ['go'], action: 'e1()' });
  b.t(x2, x1, { action: 'e2()' });
  b.t(x1, t, { action: 'e3()' });
  return b.model;
}

/** C's own exit point, by a local transition (the effect before C is exited) and an external one (after). */
function leaveOwn(): FsmModel {
  const b = new ModelBuilder('LeaveOwn');
  const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
  const s = b.state('S', 'C_r0', { exit: 'exitS()' });
  const d = b.state('D', 'r_root', { entry: 'enterD()' });
  const x = b.vertex('exitPoint', c, { name: 'x' });
  b.init(c);
  b.init(s, 'C_r0');
  b.t(c, x, { kind: 'local', triggers: ['l'], action: 'e1()' });
  b.t(c, x, { triggers: ['x'], action: 'e1()' });
  b.t(x, d, { action: 'e2()' });
  b.t(d, c, { triggers: ['back'] });
  return b.model;
}

/** A fork inside C whose targets are in P's regions: C is exited before the fork's transitions are taken. */
function forkOut(): FsmModel {
  const b = new ModelBuilder('ForkOut');
  const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
  const s = b.state('S', 'C_r0', { exit: 'exitS()' });
  const fork = b.vertex('fork', 'C_r0');
  b.state('P', 'r_root', { entry: 'enterP()' }, 2);
  const a = b.state('A', 'P_r0', { entry: 'enterA()' });
  const z = b.state('B', 'P_r1', { entry: 'enterB()' });
  b.init(c);
  b.init(s, 'C_r0');
  b.init(a, 'P_r0');
  b.init(z, 'P_r1');
  b.t(s, fork, { triggers: ['go'], action: 'e1()' });
  b.t(fork, a, { action: 'toA()' });
  b.t(fork, z, { action: 'toB()' });
  return b.model;
}

/** Composite completion through final states, initial effects, multiple triggers, two-level entry point routing, invariant. */
function composite(): FsmModel {
  const b = new ModelBuilder('Composite');
  const idle = b.state('Idle');
  const p = b.state('P', 'r_root', { entry: 'enterP()', exit: 'exitP()', invariant: 'okP()' }, 2);
  const a = b.state('A', 'P_r0');
  const fa = b.vertex('final', 'P_r0');
  const q = b.state('Q', 'P_r1', { entry: 'enterQ()' }, 1);
  const q1 = b.state('Q1', 'Q_r0');
  const q2 = b.state('Q2', 'Q_r0', { entry: 'enterQ2()' });
  const fq = b.vertex('final', 'P_r1');
  const done = b.state('Done', 'r_root', { entry: 'done()' });
  const ep = b.vertex('entryPoint', p, { name: 'deep' });
  b.t(b.vertex('initial'), idle, { action: 'boot()' });
  b.t(b.vertex('initial', 'P_r0'), a, { action: 'initA()' });
  b.t(b.vertex('initial', 'P_r1'), q);
  b.t(b.vertex('initial', 'Q_r0'), q1);
  b.t(idle, p, { triggers: ['go', 'start'] });
  b.t(idle, ep, { triggers: ['jump'] });
  b.t(ep, q2, { action: 'viaDeep()' });
  b.t(a, fa, { triggers: ['finishA'] });
  b.t(q1, q2, { triggers: ['next'] });
  b.t(q2, fq, { triggers: ['finishQ'] });
  b.t(p, done, { guard: 'canLeave()' });
  b.t(p, idle, { triggers: ['abort'] });
  return b.model;
}

function sub(): FsmModel {
  const b = new ModelBuilder('Sub');
  const s1 = b.state('S1', 'r_root', { entry: 'enterS1()' });
  const s2 = b.state('S2', 'r_root', { entry: 'enterS2()' });
  b.init(s1);
  b.t(s1, s2, { triggers: ['step'] });
  return b.model;
}

/** A submachine with a time event: its parent passes it the timers. */
function timedSub(): FsmModel {
  const b = new ModelBuilder('Sub');
  const s1 = b.state('S1', 'r_root', { entry: 'enterS1()' });
  const s2 = b.state('S2', 'r_root', { entry: 'enterS2()' });
  b.init(s1);
  b.t(s1, s2, { triggers: ['step', 'after(2s)'] });
  return b.model;
}

/** A parent without time events of its own, running a submachine that has some. */
function clocked(): FsmModel {
  const b = new ModelBuilder('Clocked');
  const s1 = b.state('Waiting', 'r_root', { entry: 'waiting()' });
  const s2 = b.state('Rung', 'r_root', { entry: 'rung()' });
  b.init(s1);
  b.t(s1, s2, { triggers: ['after(250ms)'] });
  return b.model;
}

function clockHost(): FsmModel {
  const b = new ModelBuilder('ClockHost');
  const idle = b.state('Idle');
  const run = b.state('Run', 'r_root', { submachine: 'Clocked.fsm' });
  b.init(idle);
  b.t(idle, run, { triggers: ['go'] });
  b.t(run, idle, { triggers: ['halt'] });
  return b.model;
}

/** A junction leading to a choice, for tracing: every segment taken is reported. */
function traced(): FsmModel {
  const b = new ModelBuilder('Traced');
  const s = b.state('S');
  const x = b.state('X');
  const y = b.state('Y');
  const j = b.vertex('junction', 'r_root', { id: 'j' });
  const c = b.vertex('choice', 'r_root', { id: 'c' });
  b.t(b.vertex('initial', 'r_root', { id: 'i' }), s, { id: 'tInit' });
  b.t(s, j, { triggers: ['e'], id: 'tSJ' });
  b.t(j, c, { guard: 'g()', id: 'tJC' });
  b.t(j, y, { guard: 'else', id: 'tJY' });
  b.t(c, x, { guard: 'h()', id: 'tCX' });
  b.t(c, y, { guard: 'else', id: 'tCY' });
  b.t(x, s, { triggers: ['back'], id: 'tXS' });
  b.t(y, s, { triggers: ['back'], id: 'tYS' });
  return b.model;
}

/** Deep history over a submachine state resumes the submachine. */
function host(): FsmModel {
  const b = new ModelBuilder('Host');
  const c = b.state('C', 'r_root', {}, 1);
  const p = b.state('P', 'C_r0', { submachine: 'Sub.fsm' });
  const out = b.state('Out');
  const h = b.vertex('deepHistory', 'C_r0');
  b.init(c);
  b.init(p, 'C_r0');
  b.t(c, out, { triggers: ['leave'] });
  b.t(out, h, { triggers: ['back'] });
  b.t(out, c, { triggers: ['restart'] });
  return b.model;
}

/** Terminate in one region: the other region's transition for the same event doesn't run. */
function orthoTerm(): FsmModel {
  const b = new ModelBuilder('OrthoTerm');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const bb = b.state('B', 'P_r1', { exit: 'exitB()' });
  const b2 = b.state('B2', 'P_r1');
  const t = b.vertex('terminate', 'P_r0');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(bb, 'P_r1');
  b.t(a, t, { triggers: ['kill'] });
  b.t(bb, b2, { triggers: ['kill'], action: 'tooLate()' });
  return b.model;
}

/** The machine's own entry point leading into a nested state, and exit point. */
function entryMachine(): FsmModel {
  const b = new ModelBuilder('EntryMachine');
  const a = b.state('A');
  const c = b.state('C', 'r_root', { entry: 'enterC()' }, 1);
  const c0 = b.state('C0', 'C_r0');
  const c1 = b.state('C1', 'C_r0', { entry: 'enterC1()', exit: 'exitC1()' });
  const ep = b.vertex('entryPoint', 'r_root', { name: 'inside' });
  const xp = b.vertex('exitPoint', 'r_root', { name: 'away' });
  b.init(a);
  b.init(c0, 'C_r0');
  b.t(ep, c1, { action: 'viaInside()' });
  b.t(c1, xp, { triggers: ['quit'], action: 'bye()' });
  return b.model;
}

/** An exit point reached from two orthogonal regions: the first region to reach it leaves the state. */
function both(): FsmModel {
  const b = new ModelBuilder('Both');
  const s = b.state('S', 'r_root', { exit: 'exitS()' }, 2);
  const out = b.vertex('exitPoint', s, { name: 'out' });
  const a1 = b.state('A1', 'S_r0');
  const a2 = b.state('A2', 'S_r0', { exit: 'leaveA2()' });
  const b1 = b.state('B1', 'S_r1');
  const b2 = b.state('B2', 'S_r1', { exit: 'leaveB2()' });
  const done = b.state('Done');
  b.init(s);
  b.init(a1, 'S_r0');
  b.init(b1, 'S_r1');
  b.t(a1, a2, { triggers: ['a'] });
  b.t(b1, b2, { triggers: ['b'] });
  b.t(a2, out, { action: 'fromA()' });
  b.t(b2, out, { action: 'fromB()' });
  b.t(out, done);
  return b.model;
}

/** A state test in(S) in a guard. */
function stateTests(): FsmModel {
  const b = new ModelBuilder('Tests');
  const o = b.state('O', 'r_root', {}, 2);
  const a = b.state('A', 'O_r0');
  const done = b.state('Done', 'O_r0');
  const idle = b.state('Idle', 'O_r1');
  const busy = b.state('Busy', 'O_r1');
  b.init(o);
  b.init(a, 'O_r0');
  b.init(idle, 'O_r1');
  b.t(a, done, { triggers: ['finish'], guard: '!in(Busy)' });
  b.t(idle, busy, { triggers: ['work'] });
  b.t(busy, idle, { triggers: ['rest'] });
  return b.model;
}

/** A junction without [else]: no true guard, no transition. */
function noElse(): FsmModel {
  const b = new ModelBuilder('NoElse');
  const s = b.state('S', 'r_root', { exit: 'leaveS()' });
  const x = b.state('X');
  const j = b.vertex('junction');
  b.init(s);
  b.t(s, j, { triggers: ['e'] });
  b.t(j, x, { guard: 'c()' });
  return b.model;
}

/** `all`: the events the state's other transitions don't name, not the deferred ones nor time events. */
function any(): FsmModel {
  const b = new ModelBuilder('Any');
  const s = b.state('S', 'r_root', { deferrable: ['later'] });
  const t = b.state('T');
  b.init(s);
  b.t(s, s, { triggers: ['all'], kind: 'internal', action: 'took()' });
  b.t(s, t, { triggers: ['go'] });
  b.t(s, t, { triggers: ['after(1s)'], guard: 'never()' });
  b.t(t, s, { triggers: ['other'] });
  b.t(t, t, { triggers: ['later'], kind: 'internal', action: 'later()' });
  return b.model;
}

/** Several true guards on a choice or junction: the first in file order, else last. */
function guards(kind: 'choice' | 'junction'): FsmModel {
  const b = new ModelBuilder(kind === 'choice' ? 'ChoiceGuards' : 'JunctionGuards');
  const s = b.state('S');
  const x = b.state('X');
  const y = b.state('Y');
  const z = b.state('Z');
  const p = b.vertex(kind);
  b.init(s);
  b.t(s, p, { triggers: ['e'] });
  b.t(p, z, { guard: 'else' });
  b.t(p, x, { guard: 'g1()' });
  b.t(p, y, { guard: 'g2()' });
  b.t(x, s, { triggers: ['back'] });
  b.t(y, s, { triggers: ['back'] });
  return b.model;
}

/** Conflicting transitions of a state: the first enabled in file order. */
function conflict(): FsmModel {
  const b = new ModelBuilder('Conflict');
  const s = b.state('S');
  const x = b.state('X');
  const y = b.state('Y');
  b.init(s);
  b.t(s, x, { triggers: ['e'], guard: 'a()' });
  b.t(s, y, { triggers: ['e'], guard: 'b()' });
  b.t(x, s, { triggers: ['back'] });
  b.t(y, s, { triggers: ['back'] });
  return b.model;
}

/** Two orthogonal regions leaving their state on the same event: the first region's transition. */
function regionsLeaving(): FsmModel {
  const b = new ModelBuilder('Regions');
  const o = b.state('O', 'r_root', { exit: 'exitO()' }, 2);
  const a = b.state('A', 'O_r0');
  const bb = b.state('B', 'O_r1');
  b.init(o);
  b.init(a, 'O_r0');
  b.init(bb, 'O_r1');
  b.t(a, b.state('Out1'), { triggers: ['e'], guard: 'ga()', action: 'fa()' });
  b.t(bb, b.state('Out2'), { triggers: ['e'], guard: 'gb()', action: 'fb()' });
  return b.model;
}

/** Completion events of two regions, and an event sent meanwhile. */
function completions(): FsmModel {
  const b = new ModelBuilder('Completions');
  const idle = b.state('Idle');
  b.state('P', 'r_root', {}, 2);
  const a1 = b.state('A1', 'P_r0');
  const a2 = b.state('A2', 'P_r0');
  const b1 = b.state('B1', 'P_r1');
  const b2 = b.state('B2', 'P_r1');
  const fork = b.vertex('fork');
  b.init(idle);
  b.t(idle, fork, { triggers: ['go'], action: 'sendX()' });
  b.t(fork, a1);
  b.t(fork, b1);
  b.t(a1, a2, { action: 'ca()' });
  b.t(b1, b2, { action: 'cb()' });
  b.t(a2, a2, { triggers: ['x'], kind: 'internal', action: 'xa()' });
  b.t(b2, b2, { triggers: ['x'], kind: 'internal', action: 'xb()' });
  return b.model;
}

/** Events sent from actions. */
function queue(): FsmModel {
  const b = new ModelBuilder('Queue');
  const s = b.state('S');
  const t = b.state('T');
  b.init(s);
  b.t(s, t, { triggers: ['go'], action: 'sendAB()' });
  b.t(s, b.state('Wrong'), { triggers: ['a'] });
  b.t(t, t, { triggers: ['a'], kind: 'internal', action: 'fa()' });
  b.t(t, t, { triggers: ['b'], kind: 'internal', action: 'fb()' });
  b.t(t, t, { triggers: ['c'], kind: 'internal', action: 'fc()' });
  return b.model;
}

/** Several deferred events, a completion event and an event sent meanwhile. */
function deferred(): FsmModel {
  const b = new ModelBuilder('Deferred');
  const busy = b.state('Busy', 'r_root', { deferrable: ['a', 'b'] });
  const mid = b.state('Mid');
  const idle = b.state('Idle');
  b.init(busy);
  b.t(busy, mid, { triggers: ['done'], action: 'sendC()' });
  b.t(mid, idle, { action: 'mid()' });
  b.t(mid, mid, { triggers: ['a'], kind: 'internal', action: 'tooEarly()' });
  b.t(idle, idle, { triggers: ['a'], kind: 'internal', action: 'fa()' });
  b.t(idle, idle, { triggers: ['b'], kind: 'internal', action: 'fb()' });
  b.t(idle, idle, { triggers: ['c'], kind: 'internal', action: 'fc()' });
  return b.model;
}

/** A substate deferring the event of its enclosing state's transition. */
function enclosing(): FsmModel {
  const b = new ModelBuilder('Enclosing');
  const c = b.state('C', 'r_root', {}, 1);
  const s = b.state('S', 'C_r0', { deferrable: ['e'] });
  const s2 = b.state('S2', 'C_r0');
  b.init(c);
  b.init(s, 'C_r0');
  b.t(c, b.state('Out'), { triggers: ['e'] });
  b.t(s, s2, { triggers: ['next'] });
  return b.model;
}

/** The order of orthogonal regions, entered and left. */
function regionOrder(): FsmModel {
  const b = new ModelBuilder('RegionOrder');
  const idle = b.state('Idle');
  const p = b.state('P', 'r_root', { entry: 'enterP()', exit: 'exitP()' }, 2);
  const a = b.state('A', 'P_r0', { entry: 'enterA()', exit: 'exitA()' });
  const bb = b.state('B', 'P_r1', { entry: 'enterB()', exit: 'exitB()' });
  b.init(idle);
  b.init(a, 'P_r0');
  b.init(bb, 'P_r1');
  b.t(idle, p, { triggers: ['go'] });
  b.t(p, idle, { triggers: ['leave'] });
  return b.model;
}

/** A fork, or an entry point, whose transitions are in the reverse order of their regions. */
function reversed(via: 'fork' | 'entryPoint'): FsmModel {
  const b = new ModelBuilder(via === 'fork' ? 'Fork' : 'EntryFork');
  const idle = b.state('Idle');
  const p = b.state('P', 'r_root', { entry: 'enterP()' }, 2);
  const a = b.state('A', 'P_r0', { entry: 'enterA()' });
  const bb = b.state('B', 'P_r1', { entry: 'enterB()' });
  const v = via === 'fork' ? b.vertex('fork') : b.vertex('entryPoint', p, { name: 'in' });
  b.init(idle);
  b.t(idle, v, { triggers: ['go'] });
  b.t(v, bb, { action: 'toB()' });
  b.t(v, a, { action: 'toA()' });
  return b.model;
}

/** A protocol machine with a deferred event, a time event and a completion transition. */
function session(): FsmModel {
  const b = new ModelBuilder('Session', 'protocol');
  b.model.context = 'Session';
  const idle = b.state('Idle');
  const busy = b.state('Busy', 'r_root', { deferrable: ['open'] });
  const cooling = b.state('Cooling');
  b.init(idle);
  b.t(idle, busy, { triggers: ['open'] });
  b.t(busy, cooling, { triggers: ['after(1s)'] });
  b.t(cooling, idle);
  return b.model;
}

/** A protocol machine with an event that only a state's defer names. */
function pinged(): FsmModel {
  const b = new ModelBuilder('Pinged', 'protocol');
  b.model.context = 'Pinged';
  const idle = b.state('Idle');
  const busy = b.state('Busy', 'r_root', { deferrable: ['ping'] });
  b.init(idle);
  b.t(idle, busy, { triggers: ['open'] });
  b.t(busy, idle, { triggers: ['close'] });
  return b.model;
}

/** A protocol transition with a postcondition. */
function lamp(): FsmModel {
  const b = new ModelBuilder('Lamp', 'protocol');
  b.model.context = 'Lamp';
  const off = b.state('Off');
  const on = b.state('On');
  b.init(off);
  b.t(off, on, { triggers: ['press'], postcondition: 'isLit()' });
  b.t(on, off, { triggers: ['press'] });
  return b.model;
}

/** A terminate in one region of P: the source is left; the other region's do activity is aborted, without its exit. */
function termAbort(): FsmModel {
  const b = new ModelBuilder('TermAbort');
  const p = b.state('P', 'r_root', { exit: 'leaveP()' }, 2);
  const s = b.state('S', 'P_r0', { exit: 'leaveS()', doActivity: 'crunch()' });
  const r = b.state('R', 'P_r1', { exit: 'leaveR()', doActivity: 'spin()' });
  const t = b.vertex('terminate', 'P_r0');
  b.init(p);
  b.init(s, 'P_r0');
  b.init(r, 'P_r1');
  b.t(s, t, { triggers: ['kill'], action: 'fx()' });
  return b.model;
}

/** A submachine left through its exit point: the exit reference's branches, with [else]. */
function leaver(): FsmModel {
  const b = new ModelBuilder('Leaver');
  const w = b.state('W');
  const done = b.vertex('exitPoint', 'r_root', { name: 'done' });
  b.init(w);
  b.t(w, done, { triggers: ['finish'], action: 'inner()' });
  return b.model;
}

function leaveHost(): FsmModel {
  const b = new ModelBuilder('LeaveHost');
  b.state('Idle');
  b.init('Idle');
  b.state('Run', 'r_root', { submachine: 'Leaver.fsm', exit: 'exitRun()' });
  b.state('Good');
  b.state('Other');
  b.vertex('connectionPointRef', 'Run', { id: 'Run_done', ref: 'done', pointKind: 'exit' });
  b.t('Idle', 'Run', { triggers: ['go'] });
  b.t('Run_done', 'Good', { guard: 'ok()', action: 'toGood()' });
  b.t('Run_done', 'Other', { guard: 'else', action: 'toOther()' });
  b.t('Good', 'Run', { triggers: ['go'] });
  b.t('Other', 'Run', { triggers: ['go'] });
  return b.model;
}

/** One event in two regions: the guard of the second is evaluated before the first region's transition fires. */
function guardsFirst(): FsmModel {
  const b = new ModelBuilder('GuardsFirst');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const a2 = b.state('A2', 'P_r0');
  const c = b.state('B', 'P_r1');
  const c2 = b.state('B2', 'P_r1');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(c, 'P_r1');
  b.t(a, a2, { triggers: ['e'], action: 'open()' });
  b.t(c, c2, { triggers: ['e'], guard: 'isOpen()' });
  return b.model;
}

/** UML Figure 14.2: from S11 through an exit point of S1 and an entry point of T11, to T111. */
function figure(): FsmModel {
  const b = new ModelBuilder('Figure');
  const s = b.state('S', 'r_root', {}, 1);
  const s1 = b.state('S1', 'S_r0', { exit: 'xS1()' }, 1);
  const s11 = b.state('S11', 'S1_r0', { exit: 'xS11()' });
  b.state('T1', 'S_r0', { entry: 'eT1()' }, 1);
  const t11 = b.state('T11', 'T1_r0', { entry: 'eT11()' }, 1);
  const t111 = b.state('T111', 'T11_r0', { entry: 'eT111()' });
  const x = b.vertex('exitPoint', s1, { name: 'x' });
  const n = b.vertex('entryPoint', t11, { name: 'n' });
  b.init(s);
  b.init(s1, 'S_r0');
  b.init(s11, 'S1_r0');
  b.init(t11, 'T1_r0');
  b.init(t111, 'T11_r0');
  b.t(s11, x, { triggers: ['sig'], action: 't1()' });
  b.t(x, n, { action: 't2()' });
  b.t(n, t111, { action: 't3()' });
  return b.model;
}

function doOrder(): FsmModel {
  const b = new ModelBuilder('DoOrder');
  const s = b.state('S', 'r_root', { entry: 'enter()', doActivity: 'work()', exit: 'leave()' });
  b.init(s);
  b.t(s, b.state('T'), { triggers: ['e'] });
  return b.model;
}

function doInternal(): FsmModel {
  const b = new ModelBuilder('DoInternal');
  const s = b.state('S', 'r_root', { doActivity: 'work()' });
  b.init(s);
  b.t(s, s, { triggers: ['e'], kind: 'internal', action: 'fx()' });
  b.t(s, b.state('T'));
  return b.model;
}

/** A transition into one region of P: the other region is entered by default. */
function explicit(): FsmModel {
  const b = new ModelBuilder('Explicit');
  const a = b.state('A');
  b.state('P', 'r_root', { entry: 'enterP()' }, 2);
  const x = b.state('X', 'P_r0', { entry: 'enterX()' });
  const x2 = b.state('X2', 'P_r0', { entry: 'enterX2()' });
  const y = b.state('Y', 'P_r1', { entry: 'enterY()' });
  b.init(a);
  b.init(x, 'P_r0');
  b.init(y, 'P_r1');
  b.t(a, x2, { triggers: ['go'] });
  b.t(x, x2, { triggers: ['n'] });
  return b.model;
}

/** S defers e, and has a transition on e: the transition takes it. */
function override(): FsmModel {
  const b = new ModelBuilder('Override');
  const s = b.state('S', 'r_root', { deferrable: ['e'] });
  b.init(s);
  b.t(s, b.state('T'), { triggers: ['e'] });
  return b.model;
}

function deferComposite(): FsmModel {
  const b = new ModelBuilder('DeferComposite');
  const c = b.state('C', 'r_root', { deferrable: ['e'] }, 1);
  const a = b.state('A', 'C_r0');
  const out = b.state('Out');
  b.init(c);
  b.init(a, 'C_r0');
  b.t(a, b.state('A2', 'C_r0'), { triggers: ['n'] });
  b.t(c, out, { triggers: ['leave'] });
  b.t(out, b.state('Done'), { triggers: ['e'] });
  return b.model;
}

function historyDefault(): FsmModel {
  const b = new ModelBuilder('HistoryDefault');
  const out = b.state('Out');
  const c = b.state('C', 'r_root', {}, 1);
  const d1 = b.state('D1', 'C_r0');
  const d2 = b.state('D2', 'C_r0');
  const f = b.vertex('final', 'C_r0');
  const h = b.vertex('shallowHistory', 'C_r0');
  b.init(out);
  b.init(d1, 'C_r0');
  b.t(h, d2, { action: 'byDefault()' });
  b.t(out, h, { triggers: ['back'] });
  b.t(c, out, { triggers: ['leave'] });
  b.t(d2, f, { triggers: ['fin'] });
  b.t(d2, d1, { triggers: ['n'] });
  return b.model;
}

function historyNone(): FsmModel {
  const b = new ModelBuilder('HistoryNone');
  const out = b.state('Out');
  b.state('C', 'r_root', {}, 1);
  const d1 = b.state('D1', 'C_r0');
  const h = b.vertex('deepHistory', 'C_r0');
  b.init(out);
  b.init(d1, 'C_r0');
  b.t(out, h, { triggers: ['back'] });
  return b.model;
}

function entryDefault(): FsmModel {
  const b = new ModelBuilder('EntryDefault');
  const a = b.state('A');
  const c = b.state('C', 'r_root', { entry: 'enterC()' }, 1);
  const d = b.state('D', 'C_r0');
  const ep = b.vertex('entryPoint', c, { name: 'in' });
  b.init(a);
  b.init(d, 'C_r0');
  b.t(a, ep, { triggers: ['go'] });
  return b.model;
}

function twin(): FsmModel {
  const b = new ModelBuilder('Twin');
  b.init(b.state('X', 'r_root', { entry: 'enterX()' }));
  b.t('X', b.state('Y', 'r_root', { entry: 'enterY()' }), { triggers: ['n'] });
  return b.model;
}

/** Two submachine states using Twin. */
function twins(): FsmModel {
  const b = new ModelBuilder('Twins');
  b.state('A', 'r_root', { submachine: 'Twin.fsm' });
  b.state('B', 'r_root', { submachine: 'Twin.fsm' });
  b.init('A');
  b.t('A', 'B', { triggers: ['next'] });
  return b.model;
}

function allFinal(): FsmModel {
  const b = new ModelBuilder('AllFinal');
  const p = b.state('P', 'r_root', {}, 2);
  const a = b.state('A', 'P_r0');
  const c = b.state('C', 'P_r1');
  b.init(p);
  b.init(a, 'P_r0');
  b.init(c, 'P_r1');
  b.t(a, b.vertex('final', 'P_r0'), { triggers: ['a'] });
  b.t(c, b.vertex('final', 'P_r1'), { triggers: ['c'] });
  b.t(p, b.state('Done', 'r_root', { entry: 'done()' }));
  return b.model;
}

/** An effect before a choice or a junction whose guard it could change. */
function dynamic(kind: 'choice' | 'junction'): FsmModel {
  const b = new ModelBuilder(kind === 'choice' ? 'DynamicChoice' : 'DynamicJunction');
  const s = b.state('S');
  const v = b.vertex(kind);
  b.init(s);
  b.t(s, v, { triggers: ['e'], action: 'act()' });
  b.t(v, b.state('A'), { guard: 'ok()' });
  b.t(v, b.state('B'), { guard: 'else' });
  return b.model;
}

function group(): FsmModel {
  const b = new ModelBuilder('Group');
  const c = b.state('C', 'r_root', { exit: 'xC()' }, 1);
  const d = b.state('D', 'C_r0', { exit: 'xD()' }, 1);
  const e = b.state('E', 'D_r0', { exit: 'xE()' });
  b.init(c);
  b.init(d, 'C_r0');
  b.init(e, 'D_r0');
  b.t(c, b.state('Out'), { triggers: ['e'], action: 'fx()' });
  return b.model;
}

function guardedCompletion(): FsmModel {
  const b = new ModelBuilder('GuardedCompletion');
  const s = b.state('S');
  b.init(s);
  b.t(s, b.state('T'), { guard: 'ok()' });
  return b.model;
}

function discard(): FsmModel {
  const b = new ModelBuilder('Discard');
  const s = b.state('S');
  const t = b.state('T');
  b.init(s);
  b.t(s, t, { triggers: ['a'] });
  b.t(t, s, { triggers: ['b'] });
  return b.model;
}

function internalPriority(): FsmModel {
  const b = new ModelBuilder('InternalPriority');
  const c = b.state('C', 'r_root', {}, 1);
  const a = b.state('A', 'C_r0');
  b.init(c);
  b.init(a, 'C_r0');
  b.t(a, a, { triggers: ['e'], kind: 'internal', action: 'fx()' });
  b.t(c, b.state('Out'), { triggers: ['e'] });
  return b.model;
}

function inState(): FsmModel {
  const b = new ModelBuilder('InState');
  const s = b.state('S', 'r_root', { entry: 'enterS()', exit: 'leaveS()' });
  b.init(s);
  b.t(s, b.state('T'), { triggers: ['e'] });
  return b.model;
}

/** A protocol machine choosing a branch by its precondition. */
function valve(): FsmModel {
  const b = new ModelBuilder('Valve', 'protocol');
  b.model.context = 'Valve';
  const closed = b.state('Closed');
  const wide = b.state('Wide');
  const ajar = b.state('Ajar');
  const c = b.vertex('choice');
  b.init(closed);
  b.t(closed, c, { triggers: ['open'] });
  b.t(c, wide, { precondition: 'isWide()', postcondition: 'isOpen()' });
  b.t(c, ajar, { precondition: 'else' });
  b.t(wide, closed, { triggers: ['close'] });
  b.t(ajar, closed, { triggers: ['close'] });
  return b.model;
}

/** A submachine whose state has a do activity, used by Boss, itself used by Chief. */
function worker(): FsmModel {
  const b = new ModelBuilder('Worker');
  const w = b.state('W', 'r_root', { doActivity: 'work()' });
  b.init(w);
  b.t(w, b.vertex('final'));
  return b.model;
}

function boss(): FsmModel {
  const b = new ModelBuilder('Boss');
  b.state('P', 'r_root', { submachine: 'Worker.fsm' });
  b.init('P');
  b.t('P', b.vertex('final'));
  return b.model;
}

function chief(): FsmModel {
  const b = new ModelBuilder('Chief');
  b.state('R', 'r_root', { submachine: 'Boss.fsm' });
  b.init('R');
  b.t('R', b.state('End'));
  return b.model;
}

/** A protocol machine whose completion and time event transitions are selected by their preconditions. */
function selects(): FsmModel {
  const b = new ModelBuilder('Selects', 'protocol');
  b.model.context = 'Selects';
  b.state('S1');
  b.state('S2');
  b.state('S3');
  b.state('S4');
  b.init('S1');
  b.t('S1', 'S2', { triggers: ['go'] });
  b.t('S2', 'S1', { triggers: ['back'] });
  b.t('S2', 'S3', { precondition: 'ok()' });
  b.t('S2', 'S4', { triggers: ['after(1s)'], precondition: 'late()' });
  return b.model;
}

const cases: Record<string, Case> = {
  examples: { machines: { 'MediaPlayer.fsm': example('MediaPlayer.fsm'), 'Order.fsm': example('Order.fsm'), 'Payment.fsm': example('Payment.fsm') } },
  features: {
    machines: Object.fromEntries(
      [forks(), priority(), defer(), deferCompletion(), junctions(), local(), history('shallowHistory'), history('deepHistory'), points(), nested(), self(), term(), work(), door(), keywords(), hops(), leaveOwn(), forkOut(), composite(), sub(), host(), orthoTerm(), entryMachine(), clocked(), clockHost(), traced(), both(), stateTests(), noElse(), any(), guards('choice'), guards('junction'), conflict(), regionsLeaving(), completions(), queue(), deferred(), enclosing(), regionOrder(), reversed('fork'), reversed('entryPoint'), session(), pinged(), lamp(), termAbort(), leaver(), leaveHost(), guardsFirst(), figure(), doOrder(), doInternal(), explicit(), override(), deferComposite(), historyDefault(), historyNone(), entryDefault(), twin(), twins(), allFinal(), dynamic('choice'), dynamic('junction'), group(), guardedCompletion(), discard(), internalPriority(), inState(), valve(), worker(), boss(), chief(), selects(), brief(), waits(), halter(), halts(), hop(), loopback(), restart(), shared(), inner(), alone(), contract(), acts(), mixed(), clash(), ordered(), chooser(), picker(), underneath(), sharer(), nestedLeave(), localSelf(1), ownBorder(), topped(), toppedHost()].map((m) => [`${machineName(m)}.fsm`, m]),
    ),
  },
};

// ------------------------------------------------------------------ tests

let exe = '';
let skip = '';

before(async () => {
  const tools = await toolchain();
  if (typeof tools === 'string') {
    // Skipped on a machine without the toolchain, but a CI build must test the C++.
    if (process.env.CI) throw new Error(`The Boost.SML tests cannot run in CI: ${tools}`);
    skip = tools;
  }
  else exe = await build(Object.values(cases), tools);
}, { timeout: 600_000 });

after(() => {
  if (exe) rmSync(dirname(exe), { recursive: true, force: true });
});

function check(name: string, script: string[]) {
  return (t: { skip(message: string): void }) => {
    if (skip) return t.skip(skip);
    const { actual, expected } = play(exe, name, script);
    assert.deepEqual(actual, expected);
  };
}

describe('Boost.SML: examples', () => {
  it(
    'MediaPlayer: hierarchy, orthogonal regions, choice, exit point, deep history, timer, do activity',
    check('MediaPlayer', [
      'start',
      'take => powerDown',
      'active => Off',
      'e powerOn',
      'take => ampOn,rewind',
      'e play',
      'active => On,Playing,Stereo,HD',
      'e toggleAudio',
      'e lowBandwidth',
      'active => On,Playing,Mono,SD',
      'e pause',
      'take => startBlinkLed',
      'pending => 300000',
      'e volumeChanged',
      'take => updateVolume',
      'fire',
      'take => stopBlinkLed,saveBookmark,rewind',
      'active => On,Stopped',
      'e eject',
      'take => isTrayJammed,openTray,rewind',
      'set isTrayJammed 1',
      'e eject',
      'take => isTrayJammed,ampOff,showError',
      'active => Fault',
      'e reset',
      'take => ampOn,rewind',
      'active => On,Stopped',
      'e powerOff',
      'take => ampOff,powerDown',
      'e unplug',
      'finished => 1',
    ]),
  );

  it(
    'Order and Payment: submachine with entry and exit point references',
    check('Order', [
      'start',
      'e checkout',
      'take => Payment.requestAuthorization',
      'active => Payment',
      'e declined',
      'take => notifyCustomer',
      'active => PaymentFailed',
      'e retryPayment',
      'take => Payment.resetAttempt,Payment.requestAuthorization',
      'e approved',
      'take => Payment.capture,ship',
      'finished => 1',
      'start',
      'e checkout',
      'e cancel',
      'active => Cart',
    ]),
  );

  it(
    'Payment on its own: entry points, exit points and the listener',
    check('Payment', ['listen', 'startAt retry', 'take => resetAttempt,requestAuthorization', 'e declined', 'take => @exit failed', 'active => ']),
  );
});

describe('Boost.SML: tracing', () => {
  it(
    'reports events, states entered and left, and every segment of the transitions taken',
    check('Traced', [
      'trace',
      'start',
      'take => ~Traced transition Traced.initial#1,~Traced enter S',
      'e e',
      'take => ~Traced event e,g,g,~Traced exit S,~Traced transition S#1,~Traced transition junction1*#2,~Traced enter Y',
      'e back',
      'set g 1',
      'set h 1',
      'clear',
      'e e',
      'take => ~Traced event e,g,~Traced exit S,~Traced transition S#1,~Traced transition junction1*#1,h,~Traced transition choice1*#1,~Traced enter X',
    ]),
  );

  it(
    'names a submachine by the submachine states leading to it',
    check('Order', ['trace', 'start', 'clear', 'e checkout', 'take => ~Order event checkout,~Order exit Cart,~Order transition Cart#1,~Order enter Payment,~Order.Payment transition Payment.initial#1,~Order.Payment enter Authorizing,Payment.requestAuthorization']),
  );
});

describe('Boost.SML: semantics', () => {
  it('fork, orthogonal regions and join', check('Forks', ['start', 'e go', 'take => toA,toB,enterP', 'active => P,A1,B1', 'e a', 'active => P,A2,B1', 'e b', 'take => a2,b2,exitP,done', 'active => Done']));

  it('inner transitions take priority, and orthogonal regions both react', check('Priority', ['start', 'e e', 'take => fx,fy', 'active => P,X2,Y2', 'e e', 'active => Out']));

  it('deferred events are replayed after a state change', check('Defer', ['start', 'e req', 'active => Busy', 'e done', 'take => handle', 'active => Handling']));

  it('completion events go before deferred events', check('DeferCompletion', ['start', 'e e', 'e f', 'take => handled', 'active => V']));

  it('junctions are static: the transition only fires when a whole path is enabled', check('Junctions', ['start', 'e e', 'take => g,g', 'active => S', 'set g 1', 'e e', 'take => g,c,g,c,leaveS,toY', 'active => Y']));

  it(
    'local transitions do not leave their composite state; external ones do',
    check('Local', ['start', 'clear', 'e local', 'take => exitC1,enterC2', 'e external', 'take => exitC,enterC', 'active => C,C1']),
  );

  it('shallow history restores one level', check('ShallowHistory', ['start', 'e next', 'e leave', 'e back', 'active => C,D,D1']));

  it('deep history restores every level', check('DeepHistory', ['start', 'e next', 'e leave', 'e back', 'active => C,D,D2']));

  it('entry and exit points of a composite state', check('Points', ['start', 'e go', 'take => enterC,viaIn,inner', 'active => C,Inner', 'e quit', 'take => viaQuit,exitC,viaOut', 'active => After']));

  it(
    'transitions into and out of nested states',
    check('Nested', [
      'start',
      'e dive',
      'take => exitA,diving,enterC,enterD,enterDeep',
      'active => C,D,Deep',
      'e surface',
      'take => exitDeep,exitD,exitC,surfacing',
      'active => A',
      'e dive',
      'clear',
      'e up',
      'take => exitDeep,exitD,up',
      'active => C,C0',
    ]),
  );

  it('self transitions leave and re-enter; internal transitions do not', check('Self', ['start', 'clear', 'e self', 'take => out,fx,in', 'e internal', 'take => fx']));

  it('terminate: the source is left, then the machine stops', check('Term', ['start', 'e kill', 'e ping', 'take => leaveS,onTerminate', 'terminated => 1']));

  it(
    'terminate: the do activities of the states still active are aborted, without their exits',
    check('TermAbort', ['start', 'take => startCrunch,startSpin', 'e kill', 'take => stopCrunch,leaveS,fx,stopSpin,onTerminate', 'terminated => 1']),
  );

  it('do activities: the state completes when they end', check('Work', ['start', 'active => Working', 'done crunch', 'take => startCrunch,stopCrunch', 'active => Done']));

  it(
    'protocol machines check preconditions, postconditions and invariants, and report an event no transition takes',
    check('Door', [
      'set isClosed 1',
      'start',
      'clear',
      'e open',
      'take => isUnlocked,!precondition: Closed -> Open (open),isClosed',
      'set isUnlocked 1',
      'e open',
      'take => isUnlocked,isOpen,!postcondition: Closed -> Open (open)',
      'set isClosed 0',
      'e close',
      'take => isClosed,!invariant: Closed',
      'set isClosed 1',
      'e close',
      'take => !precondition: close,isClosed',
    ]),
  );

  it(
    'C++ keywords as names, lost completion events, timers and final states',
    check('Keywords', ['start', 'take => delete_,ready', 'active => default_', 'e union_', 'take => new_', 'pending => 1500', 'fire', 'take => class_', 'finished => 1']),
  );

  it('effects between the exits of several levels', check('Hops', ['start', 'take => enterC1,enterC2', 'e go', 'take => exitS,e1,exitC2,e2,exitC1,e3,enterT', 'active => T']));

  it(
    "a local transition to its own exit point: the effect before the state is exited, an external one's after",
    check('LeaveOwn', ['start', 'take => enterC', 'e l', 'take => exitS,e1,exitC,e2,enterD', 'active => D', 'e back', 'take => enterC', 'e x', 'take => exitS,exitC,e1,e2,enterD', 'active => D']),
  );

  it(
    'a fork whose targets are outside its state exits that state before its transitions are taken',
    check('ForkOut', ['start', 'take => enterC', 'e go', 'take => exitS,e1,exitC,toA,toB,enterP,enterA,enterB', 'active => P,A,B']),
  );

  it(
    'completion of a composite state, initial effects, several triggers, invariant',
    check('Composite', [
      'set okP 1',
      'start',
      'take => boot',
      'e start',
      'take => enterP,initA,enterQ,okP',
      'active => P,A,Q,Q1',
      'e next',
      'e finishQ',
      'e finishA',
      'take => enterQ2,okP,okP,okP,canLeave',
      'active => P,P_Final,P_Final_2',
      'set canLeave 1',
      'e abort',
      'take => exitP',
      'e go',
      'e finishA',
      'e next',
      'e finishQ',
      'take => enterP,initA,enterQ,okP,okP,enterQ2,okP,okP,canLeave,exitP,done',
      'active => Done',
    ]),
  );

  it('an entry point leading two levels down', check('Composite', ['set okP 1', 'start', 'clear', 'e jump', 'take => enterP,viaDeep,initA,enterQ,enterQ2,okP', 'active => P,A,Q,Q2']));

  it(
    'deep history resumes a submachine',
    check('Host', ['start', 'take => P.enterS1', 'e step', 'take => P.enterS2', 'e leave', 'e back', 'take => P.enterS2', 'active => C,P', 'e leave', 'e restart', 'take => P.enterS1']),
  );

  it('terminate in a region: the other regions do not fire', check('OrthoTerm', ['start', 'e kill', 'take => onTerminate', 'terminated => 1']));

  it(
    "the machine's own entry and exit points",
    check('EntryMachine', ['listen', 'startAt inside', 'take => viaInside,enterC,enterC1', 'active => C,C1', 'e quit', 'take => exitC1,bye,@exit away', 'active => ']),
  );

  it(
    'stop leaves every state; resume re-enters them',
    check('Nested', ['start', 'e dive', 'clear', 'stop', 'take => exitDeep,exitD,exitC', 'active => ', 'resume', 'take => enterC,enterD,enterDeep', 'active => C,D,Deep']),
  );
  it(
    'an exit point reached from several orthogonal regions: the first region to reach it leaves the state',
    check('Both', ['start', 'e a', 'take => leaveA2,fromA,exitS', 'active => Done']),
  );

  it(
    "an exit reference's branches are taken after the submachine left, [else] when no guard holds",
    check('LeaveHost', ['start', 'e go', 'e finish', 'take => Run.inner,ok,ok,exitRun,toOther', 'active => Other', 'set ok 1', 'e go', 'e finish', 'take => Run.inner,ok,exitRun,toGood', 'active => Good']),
  );

  it(
    'one event in several regions: every guard is evaluated before any transition fires',
    check('GuardsFirst', ['start', 'set isOpen 0', 'e e', 'take => isOpen,open', 'active => P,A2,B']),
  );

  it('a state test in(S) holds while S is active', check('Tests', ['start', 'e work', 'e finish', 'active => O,A,Busy', 'e rest', 'e finish', 'active => O,Done,Idle']));

  it('a junction whose guards are all false, without [else], does not fire', check('NoElse', ['start', 'e e', 'take => c', 'active => S', 'set c 1', 'e e', 'take => c,leaveS', 'active => X']));

  it(
    "all takes the events the state's other transitions don't name, except deferred and time events",
    check('Any', ['start', 'e other', 'take => took', 'e later', 'take => ', 'fire', 'take => never', 'e go', 'take => later', 'active => T']),
  );

  it(
    "a submachine's do activity is ended through its parent, named by the submachine states leading to it",
    (t) => {
      check('Boss', ['start', 'take => P.startWork', 'done P_work', 'take => P.stopWork', 'finished => 1'])(t);
      check('Chief', ['start', 'take => R.P.startWork', 'done R_P_work', 'take => R.P.stopWork', 'active => End'])(t);
    },
  );
  it(
    'Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost',
    check('Figure', ['start', 'clear', 'e sig', 'take => xS11,t1,xS1,t2,eT1,eT11,t3,eT111', 'active => S,T1,T11,T111']),
  );
  it(
    'a do activity starts after its entry behavior, and is aborted before its exit behavior',
    check('DoOrder', ['start', 'take => enter,startWork', 'e e', 'take => stopWork,leave']),
  );
  it('an internal transition does not stop the do activity', check('DoInternal', ['start', 'clear', 'e e', 'take => fx', 'done work', 'active => T']));
  it(
    'a transition into one region of an orthogonal state enters its other regions by default',
    check('Explicit', ['start', 'e go', 'take => enterP,enterX2,enterY', 'active => P,X2,Y']),
  );
  it('a deferred event is taken by a transition of the deferring state that names it', check('Override', ['start', 'e e', 'active => T']));
  it(
    'an event deferred by a composite state stays deferred while it is active',
    check('DeferComposite', ['start', 'e e', 'e n', 'active => C,A2', 'e leave', 'active => Done']),
  );
  it(
    "history: the default transition on the first entry and after the region's final state, else the last state",
    check('HistoryDefault', ['start', 'e back', 'take => byDefault', 'active => C,D2', 'e fin', 'e leave', 'e back', 'take => byDefault', 'active => C,D2', 'e n', 'e leave', 'e back', 'take => ', 'active => C,D1']),
  );
  it('history without a default transition: the default entry of its region', check('HistoryNone', ['start', 'e back', 'active => C,D1']));
  it('an entry point without a transition inside enters its state by default', check('EntryDefault', ['start', 'e go', 'active => C,D']));
  it(
    'two submachine states using the same machine are two instances, each with its own behaviors',
    check('Twins', ['start', 'e n', 'e next', 'e n', 'take => A.enterX,A.enterY,B.enterX,B.enterY']),
  );
  it(
    'an orthogonal state completes when every region has reached its final state',
    check('AllFinal', ['start', 'e a', 'take => ', 'e c', 'take => done', 'active => Done']),
  );
  it(
    'a choice evaluates its guards after the effects before it',
    check('DynamicChoice', ['start', 'e e', 'take => act,ok']),
  );
  it(
    'a junction evaluates its guards before the effects of its compound transition',
    // Evaluated when the transition is enabled, then again on the way through the junction: both before the effect.
    check('DynamicJunction', ['start', 'e e', 'take => ok,ok,act']),
  );
  it(
    "the machine's top state: entered first and left last, with transitions, a deferred event and a completion of its own",
    check('Topped', ['start', 'take => eTop,eA', 'active => A', 'e ping', 'take => pong', 'e reset', 'take => xA,xTop,anew,eTop,eA', 'e later', 'take => ', 'e next', 'take => xA,eB,late', 'e back', 'take => xB,xTop,eTop,eB', 'e again', 'take => xB,xTop,way,eTop,eB', 'e jump', 'take => xB,leap,eB', 'set more 1', 'e done', 'take => xB,more,xTop,loop,eTop,eA', 'finished => 0', 'set more 0', 'e jump', 'e done', 'take => xA,leap,eB,xB,more,xTop', 'finished => 1']),
  );
  it("a machine with a top state, stopped, leaves it last", check('Topped', ['start', 'clear', 'stop', 'take => xA,xTop']));
  it(
    "a submachine's top state is entered and left with the submachine state, and its transitions stay inside it",
    check('ToppedHost', ['start', 'e go', 'take => eS,S.eTop,S.eA', 'e reset', 'take => S.xA,S.xTop,S.anew,S.eTop,S.eA', 'e leave', 'take => S.xA,S.xTop,xS', 'e goIn', 'take => eS,S.eTop,S.eB', 'e done', 'take => S.xB,S.more,S.xTop,xS,over', 'active => Idle']),
  );
  it('a transition leaving a composite state exits its substates from the innermost', check('Group', ['start', 'e e', 'take => xE,xD,xC,fx']));
  it('a completion transition with a false guard is not taken', check('GuardedCompletion', ['start', 'active => S']));
  it('an event that no transition takes and no state defers is discarded', check('Discard', ['start', 'e b', 'e a', 'active => T']));
  it(
    "a substate's internal transition has priority over its enclosing state's transition",
    check('InternalPriority', ['start', 'e e', 'take => fx', 'active => C,A']),
  );
  it(
    "protocol machines select a branch by its precondition, and check the branch's postcondition",
    check('Valve', ['start', 'e open', 'take => isWide', 'active => Ajar', 'e close', 'set isWide 1', 'e open', 'take => isWide,isOpen,!postcondition: choice -> Wide', 'active => Wide']),
  );
  it(
    'the machine is in a state from before its entry behavior until after its exit behavior',
    check('InState', ['watch enterS', 'watch leaveS', 'start', 'e e', 'take => enterS[S],leaveS[S]']),
  );
  it(
    'a composite or submachine state with a do activity completes once the activity has ended',
    check('Waits', ['start', 'e fin', 'take => startWork', 'active => C,Final', 'done work', 'take => stopWork', 'active => D', 'e toS', 'take => startWork2', 'active => S', 'done work2', 'take => stopWork2', 'active => D']),
  );
  it(
    'a terminate inside a submachine terminates the whole machine',
    check('Halts', ['start', 'take => startSpin', 'e k', 'take => stopSpin,onTerminate', 'terminated => 1']),
  );
  it(
    'an exit point or exit reference can lead back into its own state',
    check('Loopback', [
      'start',
      'take => eC,eC1',
      'e x',
      'take => xC1,xC,toIn,eC,eC2',
      'e y',
      'take => xC2,xC,toC,eC,eC1',
      'e s',
      'take => xC1,xC,eS,S.eW',
      'e leave',
      'take => S.xW,xS,qToE,eS,S.eW',
      'e again',
      'take => S.xW,xS,eS,S.eW',
      'active => S',
    ]),
  );
});

// fsm-cli's docs/UML-CONFORMANCE.md, "Not defined by UML": what the generated code does where UML leaves it open.
describe('Boost.SML: semantics UML leaves undefined', () => {
  it(
    'an event one region defers and another takes is consumed: not kept for the deferring region',
    check('Shared', ['start', 'e e', 'take => takenB', 'e n', 'active => P,A2,B2']),
  );
  it(
    "an internal transition of a state and a transition of its substate on the same event: only the substate's fires",
    check('Inner', ['start', 'e e', 'take => inner', 'active => O,A2']),
  );
  it(
    'a machine run by itself starts at an entry point, and on reaching an exit point stops and reports it',
    check('Alone', ['listen', 'startAt in', 'take => viaIn', 'e quit', 'take => xA,@exit out', 'active => ']),
  );
  it(
    'protocol machines with several regions: an event is a violation only when no region takes it',
    check('Contract', ['start', 'e e', 'active => P,A2,B', 'e e', 'take => !precondition: e']),
  );
  it(
    "a protocol machine with a behavioral submachine runs the submachine's behaviors",
    check('Mixed', ['start', 'take => S.doIt', 'e go', 'take => S.act']),
  );
  it(
    'one event in orthogonal regions: the one staying inside fires first, then the one leaving the state',
    check('Clash', ['set ok 1', 'start', 'clear', 'e e', 'take => ok,xC,stay,xA,xP,again,eP', 'active => P,A,C', 'e f', 'take => ok,xA,self,xA,xC,xP,leave', 'active => Out']),
  );
  it(
    'one event in orthogonal regions: of two transitions leaving states one inside the other, the inner one fires first',
    check('NestedLeave', ['start', 'clear', 'e e', 'take => xA,xB,xP1,a,eOut1,xX,xP2,x,eOut2', 'active => Out2']),
  );
  it(
    "a state's local transition to itself enters its regions again by default, without its own exit and entry",
    check('LocalSelf1', ['start', 'e next', 'clear', 'e reset', 'take => x0b,r,e0a', 'active => C,S0a']),
  );
  it(
    "an entry point's transition to its own state's border enters its regions by default, after the effect",
    check('OwnBorder', ['start', 'clear', 'e on', 'take => xOff,eC,start,eA', 'active => C,A']),
  );
  it(
    "an entry point's transition to its state's exit point leaves the state at once: entry, effect, exit",
    check('OwnBorder', ['start', 'clear', 'e skip', 'take => xOff,eC,pass,xC,eOff', 'active => Off']),
  );
  it(
    'one event in orthogonal regions: a transition leaving its own composite state fires in region order too',
    check('Ordered', ['start', 'clear', 'e e', 'take => xQ,q,eQ,xB,b', 'active => P,Q,Q1,B2']),
  );
  it(
    "one event in orthogonal regions: a submachine's guards are evaluated first, its transitions fire at its state's place",
    check('Picker', ['set g 1', 'start', 'clear', 'e e', 'take => S.g,act,S.subAct', 'active => P,A2,S']),
  );
  it(
    "a substate's transition keeps a local transition of its enclosing state from firing, even in another region",
    check('Underneath', ['start', 'clear', 'e e', 'take => inA', 'active => P,A,B1', 'e k', 'take => xB1,loc,eB2', 'active => P,A,B2']),
  );
  it(
    'a transition leaving a state with several regions and a local transition of it, on one event: the first enabled fires',
    check('Sharer', ['start', 'clear', 'e e', 'take => g,xB1,loc,eB2', 'active => P,A,B2', 'set g 1', 'e e', 'take => g,xA,xP,leave,eOut', 'active => Out']),
  );
  it(
    'a local transition from a state with several regions restarts only the target region',
    check('Restart', ['start', 'e next', 'e up', 'clear', 'active => Player,Song2,Loud', 'e restart', 'take => xSong2,eSong1', 'active => Player,Song1,Loud']),
  );
  for (const kind of ['Choice', 'Junction']) {
    it(
      `several true guards on a ${kind.toLowerCase()}: the first true branch in file order, else last`,
      check(`${kind}Guards`, ['set g1 1', 'set g2 1', 'start', 'e e', 'active => X', 'e back', 'set g1 0', 'e e', 'active => Y']),
    );
  }

  it(
    'conflicting transitions of a state: the first enabled one in file order fires',
    check('Conflict', ['set a 1', 'set b 1', 'start', 'e e', 'active => X', 'e back', 'set a 0', 'e e', 'active => Y']),
  );

  it(
    'one event in orthogonal regions: of two transitions leaving the state, the first fires',
    check('Regions', ['set ga 1', 'set gb 1', 'start', 'clear', 'e e', 'take => ga,gb,exitO,fa', 'active => Out1']),
  );

  it(
    'simultaneous completion events: in the order their states completed, all before the next event',
    check('Completions', ['sends sendX x', 'start', 'e go', 'take => sendX,ca,cb,xa,xb']),
  );

  it(
    'order of events: first in, first out; an event sent from an action waits for its transition to end',
    check('Queue', ['sends sendAB a', 'sends sendAB b', 'sends fa c', 'start', 'e go', 'take => sendAB,fa,fb,fc', 'active => T']),
  );

  it(
    'deferred events: in arrival order, after the completion events, before the other waiting events',
    check('Deferred', ['sends sendC c', 'start', 'e a', 'e b', 'take => ', 'e done', 'take => sendC,mid,fa,fb,fc']),
  );

  it("a state deferring an event has priority over an enclosing state's transition", check('Enclosing', ['start', 'e e', 'active => C,S', 'e next', 'active => Out']));

  it(
    'orthogonal regions are entered, and left, in region order',
    check('RegionOrder', ['start', 'e go', 'take => enterP,enterA,enterB', 'e leave', 'take => exitA,exitB,exitP']),
  );

  it("fork: the branches' effects in file order, then the targets in region order", check('Fork', ['start', 'e go', 'take => toB,toA,enterP,enterA,enterB', 'active => P,A,B']));

  it('an entry point with several transitions works as a fork', check('EntryFork', ['start', 'e go', 'take => enterP,toB,toA,enterA,enterB', 'active => P,A,B']));

  it(
    "protocol machines: a completion or time event transition's precondition selects it, as a guard, never a violation",
    check('Selects', ['start', 'e go', 'take => ok', 'active => S2', 'fire', 'take => late', 'active => S2', 'e back', 'set ok 1', 'e go', 'take => ok', 'active => S3']),
  );
  it(
    'protocol machines: deferred events, time events and completion transitions are no violation',
    check('Session', ['start', 'e open', 'e open', 'fire', 'take => ', 'active => Busy']),
  );

  it(
    'protocol machines: an event that no transition names, only deferred, is allowed in every state',
    check('Pinged', ['start', 'e ping', 'e open', 'e ping', 'e close', 'take => ', 'active => Idle']),
  );

  it(
    'protocol machines: after a false postcondition, the machine stays in the state it reached and goes on',
    check('Lamp', ['start', 'e press', 'take => isLit,!postcondition: Off -> On (press)', 'active => On', 'e press', 'take => ', 'active => Off']),
  );
});

describe('Boost.SML: timers', () => {
  it(
    'a submachine runs its timers through the FsmTimers of its parent, and cancels them when left',
    check('ClockHost', ['start', 'e go', 'take => Run.waiting', 'pending => 250', 'fire', 'take => Run.rung', 'e halt', 'e go', 'clear', 'e halt', 'pending => ']),
  );

  it('FsmTimers.h is shared by the machines, and passed on to submachines with time events', async () => {
    const { files } = await generateSml({ 'Keywords.fsm': keywords(), 'Composite.fsm': composite(), 'Sub.fsm': timedSub(), 'Host.fsm': host() });
    assert.deepEqual([...files.keys()].filter((f) => f === 'FsmTimers.h'), ['FsmTimers.h']);
    assert.match(files.get('Keywords.h')!, /Keywords\(KeywordsActions& actions, FsmTimers& timers\);/);
    assert.match(files.get('Composite.h')!, /explicit Composite\(CompositeActions& actions\);/);
    assert.match(files.get('Host.h')!, /Host\(HostActions& actions, FsmTimers& timers\);/);
    assert.doesNotMatch(files.get('KeywordsActions.h')!, /Timer/);
  });
});

describe('Boost.SML: warnings and errors', () => {
  it('warns where the generated code works around Boost.SML', async () => {
    const { warnings } = await generateSml({ 'Points.fsm': points(), 'Forks.fsm': forks(), 'Local.fsm': local(), 'Nested.fsm': nested() });
    assert.deepEqual(warnings, [
      "Entry point 'C.in': Boost.SML has no entry points; transitions to it enter the state, whose initial pseudostates follow the entry point",
      "Exit point 'C.out': Boost.SML has no exit points; the state taking the event leaves the composite state through an internal event",
      "Fork 'fork': Boost.SML has no forks; transitions to it enter the composite state, whose initial pseudostates lead to the fork's targets",
      "Join 'join': Boost.SML has no joins; the completion of each source checks that the others have completed, then the composite state is left through an internal event",
      "Transition 'C -> C2 (local)': Boost.SML has no local transitions; it is written as a transition of each state of C's region, which leaves the active substate but not C",
      "Transition 'A -> Deep (dive)': Boost.SML has no transitions into a composite state's inside; it enters C, whose initial pseudostate leads on to D",
      "Transition 'Deep -> A (surface)': Boost.SML has no transitions out of a composite state's inside; Deep takes the event and C is left through an internal event",
      "Transition 'Deep -> C0 (up)': Boost.SML has no transitions out of a composite state's inside; Deep takes the event and D is left through an internal event",
    ]);
  });

  /** P with regions A1 -a-> A2 and B1, entered at A1 and B1 by default. */
  function ortho(name: string): ModelBuilder {
    const b = new ModelBuilder(name);
    b.state('P', 'r_root', { entry: 'enterP()' }, 2);
    b.state('A1', 'P_r0');
    b.state('A2', 'P_r0');
    b.state('B1', 'P_r1');
    b.init('A1', 'P_r0');
    b.init('B1', 'P_r1');
    b.t('A1', 'A2', { triggers: ['a'] });
    return b;
  }

  it("warns about each transition's own way, not about default entries it does not take", async () => {
    // The machine's default entry goes through a fork; X -> A2 enters P's inside without it.
    const b = ortho('ForkInitDive');
    b.state('X');
    const split = b.vertex('fork', 'r_root', { name: 'split' });
    b.t(b.vertex('initial'), split);
    b.t(split, 'A2', { action: 'toA()' });
    b.t(split, 'B1', { action: 'toB()' });
    b.t('P', 'X', { triggers: ['go'] });
    b.t('X', 'A2', { triggers: ['dive'] });
    const { warnings } = await generateSml({ 'ForkInitDive.fsm': b.model });
    assert.deepEqual(warnings, [
      "Transition 'initial transition of Root': Boost.SML has no transitions into a composite state's inside; it enters P, whose initial pseudostate leads on to A2",
      "Transition 'X -> A2 (dive)': Boost.SML has no transitions into a composite state's inside; it enters P, whose initial pseudostate leads on to A2",
    ]);
  });

  for (const kind of ['junction', 'choice'] as const) {
    it(`warns about a ${kind}'s way into a composite state's inside when another way goes through a fork`, async () => {
      const b = ortho('Ways');
      b.state('S');
      b.init('S');
      const p = b.vertex(kind, 'r_root', { name: 'p' });
      const f = b.vertex('fork', 'r_root', { name: 'f' });
      b.t('S', p, { triggers: ['e'] });
      b.t(p, f, { guard: 'deep()' });
      b.t(p, 'A2', { guard: 'else' });
      b.t(f, 'A2');
      b.t(f, 'B1');
      const { warnings } = await generateSml({ 'Ways.fsm': b.model });
      assert.deepEqual(warnings, [
        "Fork 'f': Boost.SML has no forks; transitions to it enter the composite state, whose initial pseudostates lead to the fork's targets",
        "Transition 'S -> p (e)': Boost.SML has no transitions into a composite state's inside; it enters P, whose initial pseudostate leads on to A2",
      ]);
    });
  }

  it('warns about every transition sharing a route, not only the first', async () => {
    // A and B both enter C at choice ch, whose else branch leaves C.
    const b = new ModelBuilder('RouteShare');
    b.state('A');
    b.state('B');
    b.state('X');
    b.state('C', 'r_root', {}, 1);
    b.state('C1', 'C_r0');
    b.init('A');
    b.init('C1', 'C_r0');
    const ch = b.vertex('choice', 'C_r0', { name: 'ch' });
    b.t('A', ch, { triggers: ['e1'] });
    b.t('B', ch, { triggers: ['e2'] });
    b.t(ch, 'C1', { guard: 'ok()' });
    b.t(ch, 'X', { guard: 'else' });
    b.t('A', 'B', { triggers: ['n'] });
    const { warnings } = await generateSml({ 'RouteShare.fsm': b.model });
    assert.deepEqual(warnings, [
      "Transition 'A -> ch (e1)': Boost.SML has no transitions out of a composite state's inside; a choice takes the event and C is left through an internal event",
      "Transition 'A -> ch (e1)': Boost.SML has no transitions into a composite state's inside; it enters C, whose initial pseudostate leads on to a choice",
      "Transition 'B -> ch (e2)': Boost.SML has no transitions out of a composite state's inside; a choice takes the event and C is left through an internal event",
      "Transition 'B -> ch (e2)': Boost.SML has no transitions into a composite state's inside; it enters C, whose initial pseudostate leads on to a choice",
    ]);
  });

  it("warns about a region's default entry on its initial transition, not on the entry points routing through it", async () => {
    // The machine's entry points in1 and in2 go to C's entry point cin, which enters C's second region at Y1 with an
    // effect; C's first region then takes its default entry after that effect, straight to D2 inside D.
    const b = new ModelBuilder('EntryPointsShare');
    const in1 = b.vertex('entryPoint', 'r_root', { name: 'in1' });
    const in2 = b.vertex('entryPoint', 'r_root', { name: 'in2' });
    b.state('A');
    b.state('C', 'r_root', {}, 2);
    b.state('D', 'C_r0', {}, 1);
    b.state('D1', 'D_r0');
    b.state('D2', 'D_r0');
    b.state('Y1', 'C_r1');
    b.init('A');
    b.init('D2', 'C_r0');
    b.init('D1', 'D_r0');
    b.init('Y1', 'C_r1');
    const cin = b.vertex('entryPoint', 'C', { name: 'cin' });
    b.t(in1, cin);
    b.t(in2, cin);
    b.t(cin, 'Y1', { action: 'fx()' });
    b.t('A', 'C', { triggers: ['go'] });
    const { warnings } = await generateSml({ 'EntryPointsShare.fsm': b.model });
    assert.deepEqual(warnings, [
      "Transition 'initial transition of C_region1': Boost.SML has no transitions into a composite state's inside; it enters D, whose initial pseudostate leads on to D2",
    ]);
  });

  it('does not warn when orthogonal regions react to the same event with guards: the guards are evaluated first', async () => {
    const b = new ModelBuilder('Ortho');
    const p = b.state('P', 'r_root', {}, 2);
    b.init(p);
    b.init(b.state('X', 'P_r0'), 'P_r0');
    b.init(b.state('Y', 'P_r1'), 'P_r1');
    b.t('X', 'X', { triggers: ['e'], kind: 'internal', action: 'fx()' });
    b.t('Y', 'Y', { triggers: ['e'], kind: 'internal', guard: 'g()' });
    const { warnings } = await generateSml({ 'Ortho.fsm': b.model });
    assert.deepEqual(warnings, []);
  });

  it('refuses what Boost.SML cannot run, and names that would not compile', async () => {
    const b = new ModelBuilder('Bad');
    const p = b.state('P', 'r_root', {}, 2);
    const x = b.state('X', 'P_r0');
    b.state('Y', 'P_r1');
    b.init(p);
    b.init(x, 'P_r0');
    b.init('Y', 'P_r1');
    b.t(p, x, { triggers: ['offer'], kind: 'local', action: 'go()' });
    b.t(x, x, { triggers: ['e'], guard: 'go()' });
    // A local completion transition of a state with several regions, written in one region, can't go with a
    // completion transition leaving the state: they aren't picked.
    b.t(x, b.vertex('final', 'P_r0'), { triggers: ['f'] });
    b.t('Y', b.vertex('final', 'P_r1'), { triggers: ['f'] });
    b.t(p, x, { kind: 'local' });
    b.t(p, b.state('Out'), { guard: 'ok()' });
    // A local transition of a state with several regions to itself leaves them all.
    b.t(p, p, { triggers: ['reset'], kind: 'local' });
    await assert.rejects(generateSml({ 'Bad.fsm': b.model }), (e: Error & { issues?: { message: string }[] }) => {
      assert.deepEqual(
        e.issues?.filter((i) => (i as { severity?: string }).severity === "error").map((i) => i.message),
        [
          "Event 'offer': its method offer() clashes with a method of the generated class Bad; rename the event",
          "'go' is called both as a behavior and as a condition: in C++ it would be two methods go() returning void and bool; rename one of them",
          "Transition 'P -> P (reset)': Boost.SML has no local transitions, and this one would leave several regions of P together, or is a completion transition along with one that leaves P",
          "Transition 'P -> X': Boost.SML has no local transitions, and this one would leave several regions of P together, or is a completion transition along with one that leaves P",
        ],
      );
      return true;
    });
  });
});
