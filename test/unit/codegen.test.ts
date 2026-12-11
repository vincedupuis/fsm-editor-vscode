import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { loadModel } from '../../src/common';
import { FakeClock, GenerateFailure, ModelBuilder, codeModel, generate, idOf, load, recorder, root, run } from './harness';
import { acts, alone, brief, chooser, clash, contract, halter, halts, hop, inner, localSelf, loopback, mixed, nestedLeave, ordered, ownBorder, picker, restart, shared, sharer, topped, toppedHost, underneath, waits } from './semanticsMachines';

const example = (name: string) => readFileSync(join(root, 'examples', name), 'utf8');

describe('examples', () => {
  it('MediaPlayer: hierarchy, orthogonal regions, choice, exit point, deep history, timer, do activity', async () => {
    const { MediaPlayer } = await load({ 'MediaPlayer.fsm': example('MediaPlayer.fsm') });
    const rec = recorder();
    const clock = new FakeClock();
    const m = new MediaPlayer(rec.actions, { clock });
    m.start();
    assert.deepEqual(rec.take(), ['powerDown']);
    assert.deepEqual(m.activeStates, ['Off']);

    m.dispatch('powerOn');
    assert.deepEqual(rec.take(), ['ampOn', 'rewind']);
    m.dispatch('play');
    assert.deepEqual(m.activeStates, ['On', 'Playing', 'Stereo', 'HD']);
    m.dispatch('toggleAudio');
    m.dispatch('lowBandwidth');
    assert.deepEqual(m.activeStates, ['On', 'Playing', 'Mono', 'SD']);

    m.dispatch('pause');
    assert.deepEqual(rec.take(), ['startBlinkLed']);
    assert.deepEqual(clock.pending, [300000]);
    m.dispatch('volumeChanged'); // internal: no exit/entry
    assert.deepEqual(rec.take(), ['updateVolume']);
    clock.fire(); // after(5m)
    assert.deepEqual(rec.take(), ['stopBlinkLed', 'saveBookmark', 'rewind']);
    assert.deepEqual(m.activeStates, ['On', 'Stopped']);

    m.dispatch('eject'); // choice, else branch
    assert.deepEqual(rec.take(), ['isTrayJammed', 'openTray', 'rewind']);
    rec.conditions.isTrayJammed = true;
    m.dispatch('eject'); // choice to the exit point 'fault'
    assert.deepEqual(rec.take(), ['isTrayJammed', 'ampOff', 'showError']);
    assert.deepEqual(m.activeStates, ['Fault']);
    m.dispatch('reset'); // deep history
    assert.deepEqual(rec.take(), ['ampOn', 'rewind']);
    assert.deepEqual(m.activeStates, ['On', 'Stopped']);

    m.dispatch('powerOff');
    assert.deepEqual(rec.take(), ['ampOff', 'powerDown']);
    m.dispatch('unplug');
    assert.equal(m.isFinished, true);
  });

  it('Order and Payment: submachine with entry and exit point references', async () => {
    const { Order } = await load({ 'Order.fsm': example('Order.fsm'), 'Payment.fsm': example('Payment.fsm') });
    const rec = recorder();
    const order = new Order(rec.actions);
    order.start();
    order.dispatch('checkout');
    assert.deepEqual(rec.take(), ['Payment.requestAuthorization']);
    assert.ok(order.isIn('Payment'));

    order.dispatch('declined'); // Declined completes, leaves through 'failed'
    assert.deepEqual(rec.take(), ['notifyCustomer']);
    assert.deepEqual(order.activeStates, ['PaymentFailed']);

    order.dispatch('retryPayment'); // enters through 'retry'
    assert.deepEqual(rec.take(), ['Payment.resetAttempt', 'Payment.requestAuthorization']);
    order.dispatch('approved'); // Payment finishes, Order completes Payment then Shipped
    assert.deepEqual(rec.take(), ['Payment.capture', 'ship']);
    assert.equal(order.isFinished, true);

    const again = new Order(rec.actions);
    again.start();
    again.dispatch('checkout');
    again.dispatch('cancel');
    assert.deepEqual(again.activeStates, ['Cart']);
  });

  it('code model of MediaPlayer', async () => {
    const cm = await codeModel(loadModel(example('MediaPlayer.fsm')));
    assert.equal(cm.machine.name, 'MediaPlayer');
    assert.deepEqual(cm.timers.map((t: any) => [t.name, t.ms]), [['Paused_after_5m', 300000]]);
    assert.deepEqual(cm.activities, ['blinkLed']);
    assert.ok(cm.features.history && cm.features.choices && cm.features.timers);
    const eject = cm.transitions.find((t: any) => t.label === 'Stopped -> choice (eject)')!;
    assert.deepEqual(
      eject.steps.map((s: any) => s.kind),
      ['exit', 'transition', 'choice'],
    );
  });
});

describe('semantics', () => {
  it('fork, orthogonal regions and join', async () => {
    const b = new ModelBuilder('Forks');
    const idle = b.state('Idle');
    const p = b.state('P', 'r_root', { entry: 'enterP()', exit: 'exitP()' }, 2);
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
    void p;
    const { Forks } = await load({ 'Forks.fsm': b.model });
    const rec = recorder();
    const m = new Forks(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['toA', 'toB', 'enterP']);
    assert.deepEqual(m.activeStates, ['P', 'A1', 'B1']);
    m.dispatch('a');
    assert.deepEqual(m.activeStates, ['P', 'A2', 'B1']);
    m.dispatch('b');
    assert.deepEqual(rec.take(), ['a2', 'b2', 'exitP', 'done']);
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it('inner transitions take priority, and orthogonal regions both react', async () => {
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
    const { Priority } = await load({ 'Priority.fsm': b.model });
    const rec = recorder();
    const m = new Priority(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['fx', 'fy']);
    assert.deepEqual(m.activeStates, ['P', 'X2', 'Y2']);
    m.dispatch('e'); // no substate reacts: P's own transition fires
    assert.deepEqual(m.activeStates, ['Out']);
  });

  it('deferred events are replayed after a state change', async () => {
    const b = new ModelBuilder('Defer');
    const busy = b.state('Busy', 'r_root', { deferrable: ['req'] });
    const idle = b.state('Idle');
    const handling = b.state('Handling', 'r_root', { entry: 'handle()' });
    b.init(busy);
    b.t(busy, idle, { triggers: ['done'] });
    b.t(idle, handling, { triggers: ['req'] });
    const { Defer } = await load({ 'Defer.fsm': b.model });
    const rec = recorder();
    const m = new Defer(rec.actions);
    m.start();
    m.dispatch('req');
    assert.deepEqual(m.activeStates, ['Busy']);
    m.dispatch('done');
    assert.deepEqual(rec.take(), ['handle']);
    assert.deepEqual(m.activeStates, ['Handling']);
  });

  it('junctions are static: the transition only fires when a whole path is enabled', async () => {
    const b = new ModelBuilder('Junctions');
    const s = b.state('S', 'r_root', { exit: 'leaveS()' });
    const x = b.state('X');
    const y = b.state('Y');
    const j = b.vertex('junction');
    b.init(s);
    b.t(s, j, { triggers: ['e'], guard: 'g()' });
    b.t(j, x, { guard: 'c()' });
    b.t(j, y, { guard: 'else', action: 'toY()' });
    const { Junctions } = await load({ 'Junctions.fsm': b.model });
    const rec = recorder();
    const m = new Junctions(rec.actions);
    m.start();
    m.dispatch('e'); // g() is false: nothing happens, S is not left
    assert.deepEqual(rec.take(), ['g', 'g']);
    assert.deepEqual(m.activeStates, ['S']);
    rec.conditions.g = true;
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['g', 'c', 'g', 'c', 'leaveS', 'toY']);
    assert.deepEqual(m.activeStates, ['Y']);
  });

  // The validator rejects these models (validation.test.ts): the code model only translates machines it accepts.
  for (const kind of ['junction', 'choice'] as const) {
    it(`a cycle of ${kind}s is a validation error, at its first ${kind}`, async () => {
      const b = new ModelBuilder('Cycle');
      const s = b.state('S');
      const x = b.state('X');
      const p1 = b.vertex(kind, 'r_root', { name: 'p1' });
      const p2 = b.vertex(kind, 'r_root', { name: 'p2' });
      b.init(s);
      b.t(s, p1, { triggers: ['e'] });
      b.t(p1, p2, { guard: 'a()' });
      b.t(p1, x, { guard: 'else' });
      b.t(p2, p1, { guard: 'b()' });
      b.t(p2, x, { guard: 'else' });
      await assert.rejects(load({ 'Cycle.fsm': b.model }), (e: unknown) => {
        assert.ok(e instanceof GenerateFailure);
        assert.deepEqual(
          e.issues.filter((i) => i.severity === 'error').map((i) => [i.id, i.message]),
          [[idOf(b.model, p1), `${kind === 'junction' ? 'Junctions' : 'Choices'} form a cycle without a state: 'p1' -> 'p2' -> 'p1'.`]],
        );
        return true;
      });
    });
  }

  it('a local transition to its own state\'s entry point is a validation error, not a crash', async () => {
    const b = new ModelBuilder('LocalToBorder');
    const c = b.state('C', 'r_root', {}, 1);
    const c1 = b.state('C1', 'C_r0');
    const p = b.vertex('entryPoint', c, { name: 'in' });
    b.init(c);
    b.init(c1, 'C_r0');
    b.t(p, c1);
    const t = b.t(c, p, { kind: 'local', triggers: ['e'] });
    await assert.rejects(load({ 'LocalToBorder.fsm': b.model }), (e: unknown) => {
      assert.ok(e instanceof GenerateFailure);
      assert.deepEqual(
        e.issues.filter((i) => i.severity === 'error').map((i) => [i.id, i.message]),
        [[idOf(b.model, t), 'A local transition must go from a composite state to a vertex it contains.']],
      );
      return true;
    });
  });

  it('local transitions do not leave their composite state; external ones do', async () => {
    const b = new ModelBuilder('Local');
    const c = b.state('C', 'r_root', { entry: 'enterC()', exit: 'exitC()' }, 1);
    const c1 = b.state('C1', 'C_r0', { exit: 'exitC1()' });
    const c2 = b.state('C2', 'C_r0', { entry: 'enterC2()' });
    b.init(c);
    b.init(c1, 'C_r0');
    b.t(c, c2, { triggers: ['local'], kind: 'local' });
    b.t(c, c1, { triggers: ['external'] });
    const { Local } = await load({ 'Local.fsm': b.model });
    const rec = recorder();
    const m = new Local(rec.actions);
    m.start();
    rec.take();
    m.dispatch('local');
    assert.deepEqual(rec.take(), ['exitC1', 'enterC2']);
    m.dispatch('external');
    assert.deepEqual(rec.take(), ['exitC', 'enterC']);
    assert.deepEqual(m.activeStates, ['C', 'C1']);
  });

  it('shallow history restores one level, deep history every level', async () => {
    for (const kind of ['shallowHistory', 'deepHistory'] as const) {
      const b = new ModelBuilder('History');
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
      const { History } = await load({ 'History.fsm': b.model });
      const m = new History(recorder().actions);
      m.start();
      m.dispatch('next');
      m.dispatch('leave');
      m.dispatch('back');
      assert.deepEqual(m.activeStates, kind === 'deepHistory' ? ['C', 'D', 'D2'] : ['C', 'D', 'D1'], kind);
    }
  });

  it('entry and exit points of a composite state', async () => {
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
    const { Points } = await load({ 'Points.fsm': b.model });
    const rec = recorder();
    const m = new Points(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['enterC', 'viaIn', 'inner']);
    assert.deepEqual(m.activeStates, ['C', 'Inner']);
    m.dispatch('quit');
    // UML 14.2.3.4.6: the state is exited between the actions of the transitions entering and leaving the point.
    assert.deepEqual(rec.take(), ['viaQuit', 'exitC', 'viaOut']);
    assert.deepEqual(m.activeStates, ['After']);
  });

  it('exit points of several levels: each state is exited after the action entering its point', async () => {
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
    const { Hops } = await load({ 'Hops.fsm': b.model });
    const rec = recorder();
    const m = new Hops(rec.actions);
    m.start();
    rec.take();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['exitS', 'e1', 'exitC2', 'e2', 'exitC1', 'e3', 'enterT']);
  });

  it('a local transition to its own exit point runs its effect before the state is exited, an external one after', async () => {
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
    const { LeaveOwn } = await load({ 'LeaveOwn.fsm': b.model });
    const rec = recorder();
    const m = new LeaveOwn(rec.actions);
    m.start();
    rec.take();
    m.dispatch('l');
    assert.deepEqual(rec.take(), ['exitS', 'e1', 'exitC', 'e2', 'enterD']);
    m.dispatch('back');
    rec.take();
    m.dispatch('x');
    assert.deepEqual(rec.take(), ['exitS', 'exitC', 'e1', 'e2', 'enterD']);
  });

  it('a fork whose targets are outside its state exits that state before its transitions are taken', async () => {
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
    const { ForkOut } = await load({ 'ForkOut.fsm': b.model });
    const rec = recorder();
    const m = new ForkOut(rec.actions);
    m.start();
    rec.take();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['exitS', 'e1', 'exitC', 'toA', 'toB', 'enterP', 'enterA', 'enterB']);
  });

  it("an exit reference's branches are taken after the submachine left, [else] when no guard holds", async () => {
    const sub = new ModelBuilder('Leaver');
    sub.state('W');
    sub.init('W');
    sub.t('W', sub.vertex('exitPoint', 'r_root', { name: 'done' }), { triggers: ['finish'], action: 'inner()' });
    const top = new ModelBuilder('LeaveHost');
    top.state('Idle');
    top.init('Idle');
    top.state('Run', 'r_root', { submachine: 'Leaver.fsm', exit: 'exitRun()' });
    top.state('Good');
    top.state('Other');
    top.vertex('connectionPointRef', 'Run', { id: 'Run_done', ref: 'done', pointKind: 'exit' });
    top.t('Idle', 'Run', { triggers: ['go'] });
    top.t('Run_done', 'Good', { guard: 'ok()', action: 'toGood()' });
    top.t('Run_done', 'Other', { guard: 'else', action: 'toOther()' });
    top.t('Good', 'Run', { triggers: ['go'] });
    top.t('Other', 'Run', { triggers: ['go'] });
    const { LeaveHost } = await load({ 'LeaveHost.fsm': top.model, 'Leaver.fsm': sub.model });
    const conditions: Record<string, boolean> = {};
    const rec = recorder(conditions);
    const m = new LeaveHost(rec.actions);
    m.start();
    m.dispatch('go');
    m.dispatch('finish');
    assert.deepEqual(rec.take(), ['Run.inner', 'ok', 'ok', 'exitRun', 'toOther']);
    assert.deepEqual(m.activeStates, ['Other']);
    conditions.ok = true;
    m.dispatch('go');
    m.dispatch('finish');
    assert.deepEqual(rec.take(), ['Run.inner', 'ok', 'exitRun', 'toGood']);
    assert.deepEqual(m.activeStates, ['Good']);
  });

  it('terminate: the source is left; the do activities of the states still active are aborted, without their exits', async () => {
    const b = new ModelBuilder('TermAbort');
    const p = b.state('P', 'r_root', { exit: 'leaveP()' }, 2);
    const s = b.state('S', 'P_r0', { exit: 'leaveS()', doActivity: 'crunch()' });
    const r = b.state('R', 'P_r1', { exit: 'leaveR()', doActivity: 'spin()' });
    const t = b.vertex('terminate', 'P_r0');
    b.init(p);
    b.init(s, 'P_r0');
    b.init(r, 'P_r1');
    b.t(s, t, { triggers: ['kill'], action: 'fx()' });
    const { TermAbort } = await load({ 'TermAbort.fsm': b.model });
    const rec = recorder();
    const m = new TermAbort(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['startCrunch', 'startSpin']);
    m.dispatch('kill');
    assert.deepEqual(rec.take(), ['stopCrunch', 'leaveS', 'fx', 'stopSpin', 'onTerminate']);
    assert.equal(m.isTerminated, true);
  });

  it('one event in several regions: every guard is evaluated before any transition fires', async () => {
    const b = new ModelBuilder('GuardsFirst');
    const p = b.state('P', 'r_root', {}, 2);
    b.init(p);
    b.init(b.state('A', 'P_r0'), 'P_r0');
    b.init(b.state('B', 'P_r1'), 'P_r1');
    b.t('A', b.state('A2', 'P_r0'), { triggers: ['e'], action: 'open()' });
    b.t('B', b.state('B2', 'P_r1'), { triggers: ['e'], guard: 'isOpen()' });
    const { GuardsFirst } = await load({ 'GuardsFirst.fsm': b.model });
    const rec = recorder();
    const m = new GuardsFirst(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['isOpen', 'open']);
    assert.deepEqual(m.activeStates, ['P', 'A2', 'B']);
  });

  it('self transitions leave and re-enter; internal transitions do not', async () => {
    const b = new ModelBuilder('Self');
    const s = b.state('S', 'r_root', { entry: 'in()', exit: 'out()' });
    b.init(s);
    b.t(s, s, { triggers: ['self'], action: 'fx()' });
    b.t(s, s, { triggers: ['internal'], kind: 'internal', action: 'fx()' });
    const { Self } = await load({ 'Self.fsm': b.model });
    const rec = recorder();
    const m = new Self(rec.actions);
    m.start();
    rec.take();
    m.dispatch('self');
    assert.deepEqual(rec.take(), ['out', 'fx', 'in_']); // `in` is a TypeScript keyword: the id helper escapes it
    m.dispatch('internal');
    assert.deepEqual(rec.take(), ['fx']);
  });

  it('terminate stops the machine', async () => {
    const b = new ModelBuilder('Term');
    const s = b.state('S');
    const t = b.vertex('terminate');
    b.init(s);
    b.t(s, t, { triggers: ['kill'] });
    b.t(s, s, { triggers: ['ping'], kind: 'internal', action: 'pong()' });
    const { Term } = await load({ 'Term.fsm': b.model });
    const rec = recorder();
    const m = new Term(rec.actions);
    m.start();
    m.dispatch('kill');
    m.dispatch('ping');
    assert.deepEqual(rec.take(), ['onTerminate']);
    assert.equal(m.isTerminated, true);
  });

  it('a choice without [else] is refused: it could get stuck after leaving its source', async () => {
    const b = new ModelBuilder('Choice');
    const s = b.state('S');
    const x = b.state('X');
    const c = b.vertex('choice');
    b.init(s);
    b.t(s, c, { triggers: ['e'] });
    b.t(c, x, { guard: 'ok()' });
    await assert.rejects(load({ 'Choice.fsm': b.model }), /A choice needs an \[else\] branch/);
  });

  it('a state test in(S) holds while S is active', async () => {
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
    const { Tests } = await load({ 'Tests.fsm': b.model });
    const m = new Tests(recorder().actions);
    m.start();
    m.dispatch('work');
    m.dispatch('finish'); // Busy is active: refused
    assert.deepEqual(m.activeStates, ['O', 'A', 'Busy']);
  });

  it('an exit point reached from several orthogonal regions: the first region to reach it leaves the state', async () => {
    const b = new ModelBuilder('Both');
    const s = b.state('S', 'r_root', { exit: 'exitS()' }, 2);
    const out = b.vertex('exitPoint', 'S', { name: 'out' });
    const a1 = b.state('A1', 'S_r0');
    const a2 = b.state('A2', 'S_r0', { exit: 'leaveA2()' });
    const b1 = b.state('B1', 'S_r1', { exit: 'leaveB1()' });
    const b2 = b.state('B2', 'S_r1', { exit: 'leaveB2()' });
    const done = b.state('Done');
    b.init(s);
    b.init(a1, 'S_r0');
    b.init(b1, 'S_r1');
    b.t(a1, a2, { triggers: ['a'] });
    b.t(b1, b2, { triggers: ['b'] });
    b.t(a2, out, { action: 'fromA()' });
    b.t(b2, out, { triggers: ['go'], guard: 'ok()', action: 'fromB()' });
    b.t(out, done);
    b.t(done, s, { triggers: ['back'] });
    const { Both } = await load({ 'Both.fsm': b.model });
    const rec = recorder({ ok: true });
    const m = new Both(rec.actions);
    m.start();
    m.dispatch('a');
    // A2 completes at once and leaves S through out: the other region is left with it.
    assert.deepEqual(rec.take(), ['leaveA2', 'fromA', 'leaveB1', 'exitS']);
    assert.deepEqual(m.activeStates, ['Done']);
    m.dispatch('back');
    m.dispatch('b');
    rec.take();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['ok', 'leaveB2', 'fromB', 'exitS']);
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it('a machine without an initial pseudostate is started through its entry points only', async () => {
    const b = new ModelBuilder('Points');
    const a = b.state('A');
    const p = b.vertex('entryPoint', 'r_root', { name: 'in' });
    b.t(p, a);
    const { Points } = await load({ 'Points.fsm': b.model });
    const m = new Points(recorder().actions);
    assert.equal('start' in m, false);
    m.startAt('in');
    assert.deepEqual(m.activeStates, ['A']);
  });

  it('do activities: the state completes when they end', async () => {
    const b = new ModelBuilder('Work');
    const w = b.state('Working', 'r_root', { doActivity: 'crunch()' });
    const d = b.state('Done');
    b.init(w);
    b.t(w, d);
    const { Work } = await load({ 'Work.fsm': b.model });
    const rec = recorder();
    const m = new Work(rec.actions);
    m.start();
    assert.deepEqual(m.activeStates, ['Working']);
    m.activityDone('crunch');
    assert.deepEqual(rec.take(), ['startCrunch', 'stopCrunch']);
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it('do activities: one listed twice is started, stopped and awaited once', async () => {
    const b = new ModelBuilder('Twice');
    const w = b.state('Working', 'r_root', { doActivity: 'crunch(); crunch()' });
    const d = b.state('Done');
    b.init(w);
    b.t(w, d);
    const { Twice } = await load({ 'Twice.fsm': b.model });
    const rec = recorder();
    const m = new Twice(rec.actions);
    m.start();
    m.activityDone('crunch');
    assert.deepEqual(rec.take(), ['startCrunch', 'stopCrunch']);
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it('protocol machines check preconditions, postconditions and invariants, and report an event no transition takes', async () => {
    const b = new ModelBuilder('Door', 'protocol');
    b.model.context = 'DoorController';
    const closed = b.state('Closed', 'r_root', { invariant: 'isClosed()' });
    const open = b.state('Open');
    b.init(closed);
    b.t(closed, open, { triggers: ['open'], precondition: 'isUnlocked()', postcondition: 'isOpen()' });
    b.t(open, closed, { triggers: ['close'] });
    const { Door } = await load({ 'Door.fsm': b.model });
    const rec = recorder({ isClosed: true });
    const m = new Door(rec.actions);
    m.start();
    rec.take();
    m.dispatch('open'); // precondition false: protocol violation, no transition
    assert.deepEqual(rec.take(), ['isUnlocked', '!precondition: Closed -> Open (open)', 'isClosed']);
    rec.conditions.isUnlocked = true;
    m.dispatch('open'); // postcondition isOpen() is false
    assert.deepEqual(rec.take(), ['isUnlocked', 'isOpen', '!postcondition: Closed -> Open (open)']);
    rec.conditions.isClosed = false;
    m.dispatch('close');
    assert.deepEqual(rec.take(), ['isClosed', '!invariant: Closed']);
    rec.conditions.isClosed = true;
    m.dispatch('close'); // no transition of Closed takes it: protocol violation
    assert.deepEqual(rec.take(), ['!precondition: close', 'isClosed']);
  });

  it("protocol machines select a branch by its precondition, and check the branch's postcondition", async () => {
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
    const { Valve } = await load({ 'Valve.fsm': b.model });
    const rec = recorder();
    const m = new Valve(rec.actions);
    m.start();
    m.dispatch('open'); // isWide() is false: the else branch
    assert.deepEqual(rec.take(), ['isWide']);
    assert.deepEqual(m.activeStates, ['Ajar']);
    m.dispatch('close');
    rec.conditions.isWide = true;
    m.dispatch('open'); // the first branch; its postcondition isOpen() is false
    assert.deepEqual(rec.take(), ['isWide', 'isOpen', '!postcondition: choice -> Wide']);
    assert.deepEqual(m.activeStates, ['Wide']);
  });

  it("the machine's top state: entered first and left last, with transitions, a deferred event and a completion of its own", async () => {
    const { Topped, ToppedHost } = await load({ 'ToppedHost.fsm': toppedHost(), 'Topped.fsm': topped() });
    const rec = recorder();
    const m = new Topped(rec.actions);
    const send = (event: string) => {
      m.dispatch(event);
      return rec.take();
    };
    m.start();
    assert.deepEqual(rec.take(), ['eTop', 'eA']);
    assert.deepEqual(m.activeStates, ['A']);
    assert.deepEqual(send('ping'), ['pong']);
    assert.deepEqual(send('reset'), ['xA', 'xTop', 'anew', 'eTop', 'eA']);
    assert.deepEqual(send('later'), []);
    assert.deepEqual(send('next'), ['xA', 'eB', 'late']);
    assert.deepEqual(send('back'), ['xB', 'xTop', 'eTop', 'eB']);
    assert.deepEqual(send('again'), ['xB', 'xTop', 'way', 'eTop', 'eB']);
    assert.deepEqual(send('jump'), ['xB', 'leap', 'eB']);
    rec.conditions.more = true;
    assert.deepEqual(send('done'), ['xB', 'more', 'xTop', 'loop', 'eTop', 'eA']);
    assert.equal(m.isFinished, false);
    rec.conditions.more = false;
    assert.deepEqual(send('jump'), ['xA', 'leap', 'eB']);
    assert.deepEqual(send('done'), ['xB', 'more', 'xTop']);
    assert.equal(m.isFinished, true);
    m.start();
    rec.take();
    m.stop();
    assert.deepEqual(rec.take(), ['xA', 'xTop']);

    // As a submachine: it is entered and left with its state, and its own transitions stay inside the state.
    const host = new ToppedHost(rec.actions);
    const step = (event: string) => {
      host.dispatch(event);
      return rec.take();
    };
    host.start();
    assert.deepEqual(step('go'), ['eS', 'S.eTop', 'S.eA']);
    assert.deepEqual(step('reset'), ['S.xA', 'S.xTop', 'S.anew', 'S.eTop', 'S.eA']);
    assert.deepEqual(step('leave'), ['S.xA', 'S.xTop', 'xS']);
    assert.deepEqual(step('goIn'), ['eS', 'S.eTop', 'S.eB']);
    assert.deepEqual(step('done'), ['S.xB', 'S.more', 'S.xTop', 'xS', 'over']);
    assert.deepEqual(host.activeStates, ['Idle']);
  });

  it('enters each top-level region once through an entry point targeting another top-level region', async () => {
    const sub = new ModelBuilder('Sub');
    sub.top.regions = [{ id: 'r1', name: 'one' }, { id: 'r2', name: 'two' }];
    sub.state('A', 'r1', { entry: 'enterA()' });
    sub.state('B', 'r2', { entry: 'enterB()' });
    sub.state('C', 'r2', { entry: 'enterC()' });
    sub.init('A', 'r1');
    sub.init('B', 'r2');
    sub.t(sub.vertex('entryPoint', 'r1', { id: 'ep', name: 'in' }), 'C');
    const top = new ModelBuilder('Top');
    top.state('Idle');
    top.init('Idle');
    top.state('S', 'r_root', { submachine: 'Sub.fsm' });
    top.vertex('connectionPointRef', 'S', { id: 'ref', ref: 'in', pointKind: 'entry' });
    top.t('Idle', 'ref', { triggers: ['go'] });
    const { Top } = await load({ 'Top.fsm': top.model, 'Sub.fsm': sub.model });
    const rec = recorder();
    const m = new Top(rec.actions);
    m.start();
    rec.take();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['S.enterA', 'S.enterC']);
    const steps = (await codeModel(sub.model)).entryPoints[0].steps;
    assert.ok(!steps.some((s: any) => s.kind === 'exitRegion'));
  });

  it('a junction whose guards are all false, without [else], does not fire', async () => {
    const b = new ModelBuilder('NoElse');
    const s = b.state('S', 'r_root', { exit: 'leaveS()' });
    const x = b.state('X');
    const j = b.vertex('junction');
    b.init(s);
    b.t(s, j, { triggers: ['e'] });
    b.t(j, x, { guard: 'c()' });
    const { NoElse } = await load({ 'NoElse.fsm': b.model });
    const rec = recorder();
    const m = new NoElse(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['c']);
    assert.deepEqual(m.activeStates, ['S']);
    rec.conditions.c = true;
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['c', 'leaveS']);
    assert.deepEqual(m.activeStates, ['X']);
  });

  it('a transition with several triggers fires on each of them', async () => {
    const b = new ModelBuilder('Triggers');
    const s = b.state('S');
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { triggers: ['go', 'start'] });
    b.t(t, s, { triggers: ['back'] });
    const { Triggers } = await load({ 'Triggers.fsm': b.model });
    const m = new Triggers(recorder().actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(m.activeStates, ['T']);
    m.dispatch('back');
    m.dispatch('start');
    assert.deepEqual(m.activeStates, ['T']);
  });

  it("all takes the events the state's other transitions don't name, except deferred and time events", async () => {
    const b = new ModelBuilder('Any');
    const s = b.state('S', 'r_root', { deferrable: ['later'] });
    const t = b.state('T');
    b.init(s);
    b.t(s, s, { triggers: ['all'], kind: 'internal', action: 'took()' });
    b.t(s, t, { triggers: ['go'] });
    b.t(s, t, { triggers: ['after(1s)'], guard: 'never()' });
    b.t(t, s, { triggers: ['other'] });
    b.t(t, t, { triggers: ['later'], kind: 'internal', action: 'later()' });
    const { Any } = await load({ 'Any.fsm': b.model });
    const rec = recorder();
    const clock = new FakeClock();
    const m = new Any(rec.actions, { clock });
    m.start();
    m.dispatch('other');
    assert.deepEqual(rec.take(), ['took']);
    m.dispatch('later'); // deferred: all doesn't take it
    assert.deepEqual(rec.take(), []);
    clock.fire(); // the time event isn't received by all
    assert.deepEqual(rec.take(), ['never']);
    m.dispatch('go'); // named by its own transition
    assert.deepEqual(rec.take(), ['later']);
    assert.deepEqual(m.activeStates, ['T']);
  });

  it("a submachine's do activity is ended through its parent, named by the submachine states leading to it", async () => {
    const worker = new ModelBuilder('Worker');
    const w = worker.state('W', 'r_root', { doActivity: 'work()' });
    worker.init(w);
    worker.t(w, worker.vertex('final'));
    const boss = new ModelBuilder('Boss');
    boss.state('P', 'r_root', { submachine: 'Worker.fsm' });
    boss.init('P');
    boss.t('P', boss.vertex('final'));
    const chief = new ModelBuilder('Chief');
    chief.state('R', 'r_root', { submachine: 'Boss.fsm' });
    chief.init('R');
    chief.t('R', chief.state('End'));
    const { Boss, Chief } = await load({ 'Chief.fsm': chief.model, 'Boss.fsm': boss.model, 'Worker.fsm': worker.model });
    const rec = recorder();
    const m = new Boss(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['P.startWork']);
    m.activityDone('P.work');
    assert.deepEqual(rec.take(), ['P.stopWork']);
    assert.equal(m.isFinished, true);
    const top = new Chief(rec.actions);
    top.start();
    assert.deepEqual(rec.take(), ['R.P.startWork']);
    top.activityDone('R.P.work');
    assert.deepEqual(rec.take(), ['R.P.stopWork']);
    assert.deepEqual(top.activeStates, ['End']);
  });

  it('Figure 14.2: exits up to the least common ancestor, the effect, then the entries from the outermost', async () => {
    const b = new ModelBuilder('Figure');
    const s = b.state('S', 'r_root', {}, 1);
    const s1 = b.state('S1', 'S_r0', { exit: 'xS1()' }, 1);
    const s11 = b.state('S11', 'S1_r0', { exit: 'xS11()' });
    const t1 = b.state('T1', 'S_r0', { entry: 'eT1()' }, 1);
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
    void t1;
    const { Figure } = await load({ 'Figure.fsm': b.model });
    const rec = recorder();
    const m = new Figure(rec.actions);
    m.start();
    rec.take();
    m.dispatch('sig');
    assert.deepEqual(rec.take(), ['xS11', 't1', 'xS1', 't2', 'eT1', 'eT11', 't3', 'eT111']);
    assert.deepEqual(m.activeStates, ['S', 'T1', 'T11', 'T111']);
  });

  it('a do activity starts after its entry behavior, and is aborted before its exit behavior', async () => {
    const b = new ModelBuilder('DoOrder');
    const s = b.state('S', 'r_root', { entry: 'enter()', doActivity: 'work()', exit: 'leave()' });
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { triggers: ['e'] });
    const { DoOrder } = await load({ 'DoOrder.fsm': b.model });
    const rec = recorder();
    const m = new DoOrder(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['enter', 'startWork']);
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['stopWork', 'leave']);
  });

  it('an internal transition does not stop the do activity', async () => {
    const b = new ModelBuilder('DoInternal');
    const s = b.state('S', 'r_root', { doActivity: 'work()' });
    const t = b.state('T');
    b.init(s);
    b.t(s, s, { triggers: ['e'], kind: 'internal', action: 'fx()' });
    b.t(s, t);
    const { DoInternal } = await load({ 'DoInternal.fsm': b.model });
    const rec = recorder();
    const m = new DoInternal(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['fx']);
    m.activityDone('work');
    assert.deepEqual(m.activeStates, ['T']);
  });

  it('a transition into one region of an orthogonal state enters its other regions by default', async () => {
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
    const { Explicit } = await load({ 'Explicit.fsm': b.model });
    const rec = recorder();
    const m = new Explicit(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['enterP', 'enterX2', 'enterY']);
    assert.deepEqual(m.activeStates, ['P', 'X2', 'Y']);
  });

  it('a deferred event is taken by a transition of the deferring state that names it', async () => {
    const b = new ModelBuilder('Override');
    const s = b.state('S', 'r_root', { deferrable: ['e'] });
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { triggers: ['e'] });
    const { Override } = await load({ 'Override.fsm': b.model });
    const m = new Override(recorder().actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(m.activeStates, ['T']);
  });

  it('an event deferred by a composite state stays deferred while it is active', async () => {
    const b = new ModelBuilder('DeferComposite');
    const c = b.state('C', 'r_root', { deferrable: ['e'] }, 1);
    const a = b.state('A', 'C_r0');
    const a2 = b.state('A2', 'C_r0');
    const out = b.state('Out');
    const done = b.state('Done');
    b.init(c);
    b.init(a, 'C_r0');
    b.t(a, a2, { triggers: ['n'] });
    b.t(c, out, { triggers: ['leave'] });
    b.t(out, done, { triggers: ['e'] });
    const { DeferComposite } = await load({ 'DeferComposite.fsm': b.model });
    const m = new DeferComposite(recorder().actions);
    m.start();
    m.dispatch('e');
    m.dispatch('n');
    assert.deepEqual(m.activeStates, ['C', 'A2']);
    m.dispatch('leave');
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it("history: the default transition on the first entry and after the region's final state, else the last state", async () => {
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
    const { HistoryDefault } = await load({ 'HistoryDefault.fsm': b.model });
    const rec = recorder();
    const m = new HistoryDefault(rec.actions);
    m.start();
    m.dispatch('back');
    assert.deepEqual(rec.take(), ['byDefault']);
    assert.deepEqual(m.activeStates, ['C', 'D2']);
    m.dispatch('fin');
    m.dispatch('leave');
    m.dispatch('back');
    assert.deepEqual(rec.take(), ['byDefault']);
    assert.deepEqual(m.activeStates, ['C', 'D2']);
    m.dispatch('n');
    m.dispatch('leave');
    m.dispatch('back');
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['C', 'D1']);
  });

  it('history without a default transition: the default entry of its region', async () => {
    const b = new ModelBuilder('HistoryNone');
    const out = b.state('Out');
    b.state('C', 'r_root', {}, 1);
    const d1 = b.state('D1', 'C_r0');
    const h = b.vertex('deepHistory', 'C_r0');
    b.init(out);
    b.init(d1, 'C_r0');
    b.t(out, h, { triggers: ['back'] });
    const { HistoryNone } = await load({ 'HistoryNone.fsm': b.model });
    const m = new HistoryNone(recorder().actions);
    m.start();
    m.dispatch('back');
    assert.deepEqual(m.activeStates, ['C', 'D1']);
  });

  it('an entry point without a transition inside enters its state by default', async () => {
    const b = new ModelBuilder('EntryDefault');
    const a = b.state('A');
    const c = b.state('C', 'r_root', { entry: 'enterC()' }, 1);
    const d = b.state('D', 'C_r0');
    const ep = b.vertex('entryPoint', c, { name: 'in' });
    b.init(a);
    b.init(d, 'C_r0');
    b.t(a, ep, { triggers: ['go'] });
    const { EntryDefault } = await load({ 'EntryDefault.fsm': b.model });
    const m = new EntryDefault(recorder().actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(m.activeStates, ['C', 'D']);
  });

  it('two submachine states using the same machine are two instances, each with its own behaviors', async () => {
    const sub = new ModelBuilder('Twin');
    sub.init(sub.state('X', 'r_root', { entry: 'enterX()' }));
    sub.t('X', sub.state('Y', 'r_root', { entry: 'enterY()' }), { triggers: ['n'] });
    const b = new ModelBuilder('Twins');
    b.state('A', 'r_root', { submachine: 'Twin.fsm' });
    b.state('B', 'r_root', { submachine: 'Twin.fsm' });
    b.init('A');
    b.t('A', 'B', { triggers: ['next'] });
    const { Twins } = await load({ 'Twins.fsm': b.model, 'Twin.fsm': sub.model });
    const rec = recorder();
    const m = new Twins(rec.actions);
    m.start();
    m.dispatch('n');
    m.dispatch('next');
    m.dispatch('n');
    assert.deepEqual(rec.take(), ['A.enterX', 'A.enterY', 'B.enterX', 'B.enterY']);
  });

  it('an orthogonal state completes when every region has reached its final state', async () => {
    const b = new ModelBuilder('AllFinal');
    const p = b.state('P', 'r_root', {}, 2);
    const a = b.state('A', 'P_r0');
    const c = b.state('C', 'P_r1');
    const done = b.state('Done');
    b.init(p);
    b.init(a, 'P_r0');
    b.init(c, 'P_r1');
    b.t(a, b.vertex('final', 'P_r0'), { triggers: ['a'] });
    b.t(c, b.vertex('final', 'P_r1'), { triggers: ['c'] });
    b.t(p, done);
    const { AllFinal } = await load({ 'AllFinal.fsm': b.model });
    const m = new AllFinal(recorder().actions);
    m.start();
    m.dispatch('a');
    assert.deepEqual(m.activeStates.includes('Done'), false);
    m.dispatch('c');
    assert.deepEqual(m.activeStates, ['Done']);
  });

  it('a choice evaluates its guards after the effects before it; a junction before them', async () => {
    for (const kind of ['choice', 'junction'] as const) {
      const b = new ModelBuilder('Dynamic');
      const s = b.state('S');
      const a = b.state('A');
      const c = b.state('B');
      const v = b.vertex(kind);
      b.init(s);
      b.t(s, v, { triggers: ['e'], action: 'act()' });
      b.t(v, a, { guard: 'ok()' });
      b.t(v, c, { guard: 'else' });
      const { Dynamic } = await load({ 'Dynamic.fsm': b.model });
      const rec = recorder();
      const m = new Dynamic(rec.actions);
      m.start();
      m.dispatch('e');
      const calls = rec.take();
      // A junction's guards may be evaluated more than once, all before the effect.
      if (kind === 'choice') assert.deepEqual(calls, ['act', 'ok'], kind);
      else assert.ok(calls.length >= 2 && calls.at(-1) === 'act' && calls.slice(0, -1).every((c) => c === 'ok'), `${kind}: ${calls}`);
    }
  });

  it('a transition leaving a composite state exits its substates from the innermost', async () => {
    const b = new ModelBuilder('Group');
    const c = b.state('C', 'r_root', { exit: 'xC()' }, 1);
    const d = b.state('D', 'C_r0', { exit: 'xD()' }, 1);
    const e = b.state('E', 'D_r0', { exit: 'xE()' });
    const out = b.state('Out');
    b.init(c);
    b.init(d, 'C_r0');
    b.init(e, 'D_r0');
    b.t(c, out, { triggers: ['e'], action: 'fx()' });
    const { Group } = await load({ 'Group.fsm': b.model });
    const rec = recorder();
    const m = new Group(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['xE', 'xD', 'xC', 'fx']);
  });

  it('a completion transition with a false guard is not taken', async () => {
    const b = new ModelBuilder('GuardedCompletion');
    const s = b.state('S');
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { guard: 'ok()' });
    const { GuardedCompletion } = await load({ 'GuardedCompletion.fsm': b.model });
    const m = new GuardedCompletion(recorder().actions);
    m.start();
    assert.deepEqual(m.activeStates, ['S']);
  });

  it('an event that no transition takes and no state defers is discarded', async () => {
    const b = new ModelBuilder('Discard');
    const s = b.state('S');
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { triggers: ['a'] });
    b.t(t, s, { triggers: ['b'] });
    const { Discard } = await load({ 'Discard.fsm': b.model });
    const m = new Discard(recorder().actions);
    m.start();
    m.dispatch('b');
    m.dispatch('a');
    assert.deepEqual(m.activeStates, ['T']);
  });

  it("a substate's internal transition has priority over its enclosing state's transition", async () => {
    const b = new ModelBuilder('InternalPriority');
    const c = b.state('C', 'r_root', {}, 1);
    const a = b.state('A', 'C_r0');
    const out = b.state('Out');
    b.init(c);
    b.init(a, 'C_r0');
    b.t(a, a, { triggers: ['e'], kind: 'internal', action: 'fx()' });
    b.t(c, out, { triggers: ['e'] });
    const { InternalPriority } = await load({ 'InternalPriority.fsm': b.model });
    const rec = recorder();
    const m = new InternalPriority(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['fx']);
    assert.deepEqual(m.activeStates, ['C', 'A']);
  });

  it('the machine is in a state from before its entry behavior until after its exit behavior', async () => {
    const b = new ModelBuilder('InState');
    const s = b.state('S', 'r_root', { entry: 'enterS()', exit: 'leaveS()' });
    const t = b.state('T');
    b.init(s);
    b.t(s, t, { triggers: ['e'] });
    const { InState } = await load({ 'InState.fsm': b.model });
    const seen: boolean[] = [];
    let m: any;
    m = new InState({ enterS: () => seen.push(m.isIn('S')), leaveS: () => seen.push(m.isIn('S')) });
    m.start();
    m.dispatch('e');
    assert.deepEqual(seen, [true, true]);
  });

  it('a composite or submachine state with a do activity completes once the activity has ended', async () => {
    const { Waits } = await load({ 'Waits.fsm': waits(), 'Brief.fsm': brief() });
    const rec = recorder();
    const m = new Waits(rec.actions);
    m.start();
    m.dispatch('fin');
    assert.deepEqual(rec.take(), ['startWork']);
    // The region reached its final state; C waits for its activity.
    assert.deepEqual(m.activeStates, ['C', 'Final']);
    m.activityDone('work');
    assert.deepEqual(rec.take(), ['stopWork']);
    assert.deepEqual(m.activeStates, ['D']);
    m.dispatch('toS');
    assert.deepEqual(rec.take(), ['startWork2']);
    assert.deepEqual(m.activeStates, ['S']);
    m.activityDone('work2');
    assert.deepEqual(rec.take(), ['stopWork2']);
    assert.deepEqual(m.activeStates, ['D']);
  });

  it('a terminate inside a submachine terminates the whole machine', async () => {
    const { Halts } = await load({ 'Halts.fsm': halts(), 'Halter.fsm': halter() });
    const rec = recorder();
    const m = new Halts(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['startSpin']);
    m.dispatch('k');
    // Not the other region's transition, nor the submachine's own onTerminate.
    assert.deepEqual(rec.take(), ['stopSpin', 'onTerminate']);
    assert.equal(m.isTerminated, true);
    m.dispatch('k');
    assert.deepEqual(rec.take(), []);
  });

  it('an exit point or exit reference can lead back into its own state', async () => {
    const { Loopback } = await load({ 'Loopback.fsm': loopback(), 'Hop.fsm': hop() });
    const rec = recorder();
    const m = new Loopback(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['eC', 'eC1']);
    m.dispatch('x');
    assert.deepEqual(rec.take(), ['xC1', 'xC', 'toIn', 'eC', 'eC2']);
    m.dispatch('y');
    assert.deepEqual(rec.take(), ['xC2', 'xC', 'toC', 'eC', 'eC1']);
    m.dispatch('s');
    assert.deepEqual(rec.take(), ['xC1', 'xC', 'eS', 'S.eW']);
    m.dispatch('leave');
    assert.deepEqual(rec.take(), ['S.xW', 'xS', 'qToE', 'eS', 'S.eW']);
    m.dispatch('again');
    assert.deepEqual(rec.take(), ['S.xW', 'xS', 'eS', 'S.eW']);
    assert.deepEqual(m.activeStates, ['S']);
  });
});

// fsm-cli's docs/UML-CONFORMANCE.md, "Not defined by UML": what the generated code does where UML leaves it open.
describe('semantics UML leaves undefined', () => {
  it('an event one region defers and another takes is consumed: not kept for the deferring region', async () => {
    const { Shared } = await load({ 'Shared.fsm': shared() });
    const rec = recorder();
    const m = new Shared(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['takenB']);
    m.dispatch('n');
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['P', 'A2', 'B2']);
  });

  it("an internal transition of a state and a transition of its substate on the same event: only the substate's fires", async () => {
    const { Inner } = await load({ 'Inner.fsm': inner() });
    const rec = recorder();
    const m = new Inner(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['inner']);
    assert.deepEqual(m.activeStates, ['O', 'A2']);
  });

  it('a machine run by itself starts at an entry point, and on reaching an exit point stops and reports it', async () => {
    const { Alone } = await load({ 'Alone.fsm': alone() });
    const rec = recorder();
    const exits: string[] = [];
    const m = new Alone(rec.actions, { onExitPoint: (p: string) => exits.push(p) });
    m.startAt('in');
    assert.deepEqual(rec.take(), ['viaIn']);
    m.dispatch('quit');
    assert.deepEqual(rec.take(), ['xA']);
    assert.deepEqual(exits, ['out']);
    assert.deepEqual(m.activeStates, []);
  });

  it('protocol machines with several regions: an event is a violation only when no region takes it', async () => {
    const { Contract } = await load({ 'Contract.fsm': contract() });
    const rec = recorder();
    const m = new Contract(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['P', 'A2', 'B']);
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['!precondition: e']);
  });

  it("a protocol machine with a behavioral submachine runs the submachine's behaviors", async () => {
    const { Mixed } = await load({ 'Mixed.fsm': mixed(), 'Acts.fsm': acts() });
    const rec = recorder();
    const m = new Mixed(rec.actions);
    m.start();
    assert.deepEqual(rec.take(), ['S.doIt']);
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['S.act']);
  });

  it('one event in orthogonal regions: the one staying inside fires first, then the one leaving the state', async () => {
    const { Clash } = await load({ 'Clash.fsm': clash() });
    const rec = recorder({ ok: true });
    const m = new Clash(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['ok', 'xC', 'stay', 'xA', 'xP', 'again', 'eP']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'C']);
    m.dispatch('f');
    assert.deepEqual(rec.take(), ['ok', 'xA', 'self', 'xA', 'xC', 'xP', 'leave']);
    assert.deepEqual(m.activeStates, ['Out']);
  });

  it('one event in orthogonal regions: of two transitions leaving states one inside the other, the inner one fires first', async () => {
    const { NestedLeave } = await load({ 'NestedLeave.fsm': nestedLeave() });
    const rec = recorder();
    const m = new NestedLeave(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['xA', 'xB', 'xP1', 'a', 'eOut1', 'xX', 'xP2', 'x', 'eOut2']);
    assert.deepEqual(m.activeStates, ['Out2']);
  });

  it("a state's local transition to itself enters its regions again by default, without its own exit and entry", async () => {
    const { LocalSelf2 } = await load({ 'LocalSelf2.fsm': localSelf(2) });
    const rec = recorder();
    const m = new LocalSelf2(rec.actions);
    m.start();
    m.dispatch('next');
    rec.take();
    m.dispatch('reset');
    assert.deepEqual(rec.take(), ['x0b', 'x1b', 'r', 'e0a', 'e1a']);
    assert.deepEqual(m.activeStates, ['C', 'S0a', 'S1a']);
  });

  it("an entry point's transition to its own state's border enters its regions by default, after the effect", async () => {
    const { OwnBorder } = await load({ 'OwnBorder.fsm': ownBorder() });
    const rec = recorder();
    const m = new OwnBorder(rec.actions);
    m.start();
    rec.take();
    m.dispatch('on');
    assert.deepEqual(rec.take(), ['xOff', 'eC', 'start', 'eA']);
    assert.deepEqual(m.activeStates, ['C', 'A']);
  });

  it("an entry point's transition to its state's exit point leaves the state at once: entry, effect, exit", async () => {
    const { OwnBorder } = await load({ 'OwnBorder.fsm': ownBorder() });
    const rec = recorder();
    const m = new OwnBorder(rec.actions);
    m.start();
    rec.take();
    m.dispatch('skip');
    assert.deepEqual(rec.take(), ['xOff', 'eC', 'pass', 'xC', 'eOff']);
    assert.deepEqual(m.activeStates, ['Off']);
  });

  it('one event in orthogonal regions: a transition leaving its own composite state fires in region order too', async () => {
    const { Ordered } = await load({ 'Ordered.fsm': ordered() });
    const rec = recorder();
    const m = new Ordered(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['xQ', 'q', 'eQ', 'xB', 'b']);
    assert.deepEqual(m.activeStates, ['P', 'Q', 'Q1', 'B2']);
  });

  it("one event in orthogonal regions: a submachine's guards are evaluated first, its transitions fire at its state's place", async () => {
    const { Picker } = await load({ 'Picker.fsm': picker(), 'Chooser.fsm': chooser() });
    const rec = recorder({ g: true });
    const m = new Picker(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['S.g', 'act', 'S.subAct']);
    assert.deepEqual(m.activeStates, ['P', 'A2', 'S']);
  });

  it("a substate's transition keeps a local transition of its enclosing state from firing, even in another region", async () => {
    const { Underneath } = await load({ 'Underneath.fsm': underneath() });
    const rec = recorder();
    const m = new Underneath(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['inA']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'B1']);
    m.dispatch('k');
    assert.deepEqual(rec.take(), ['xB1', 'loc', 'eB2']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'B2']);
  });

  it('a transition leaving a state with several regions and a local transition of it, on one event: the first enabled fires', async () => {
    const { Sharer } = await load({ 'Sharer.fsm': sharer() });
    const rec = recorder({ g: false });
    const m = new Sharer(rec.actions);
    m.start();
    rec.take();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['g', 'xB1', 'loc', 'eB2']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'B2']);
    rec.conditions.g = true;
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['g', 'xA', 'xP', 'leave', 'eOut']);
    assert.deepEqual(m.activeStates, ['Out']);
  });

  it('a local transition from a state with several regions restarts only the target region', async () => {
    const { Restart } = await load({ 'Restart.fsm': restart() });
    const rec = recorder();
    const m = new Restart(rec.actions);
    m.start();
    m.dispatch('next');
    m.dispatch('up');
    rec.take();
    assert.deepEqual(m.activeStates, ['Player', 'Song2', 'Loud']);
    m.dispatch('restart');
    assert.deepEqual(rec.take(), ['xSong2', 'eSong1']);
    assert.deepEqual(m.activeStates, ['Player', 'Song1', 'Loud']);
  });

  /** Actions recording every call, where an action named in `sends` dispatches its events to the machine. */
  function sender(sends: Record<string, string[]>, conditions: Record<string, boolean> = {}) {
    const rec = recorder(conditions);
    const box: { m?: any } = {};
    const actions = new Proxy(rec.actions, {
      get: (target, name) => {
        if (typeof name === 'string' && sends[name]) {
          return () => {
            target[name]();
            for (const e of sends[name]) box.m.dispatch(e);
          };
        }
        return target[name];
      },
    });
    return { rec, actions, box };
  }

  for (const kind of ['choice', 'junction'] as const) {
    it(`several true guards on a ${kind}: the first true branch in file order, else last`, async () => {
      const b = new ModelBuilder('Guards');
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
      const { Guards } = await load({ 'Guards.fsm': b.model });
      const m = new Guards(recorder({ g1: true, g2: true }).actions);
      m.start();
      m.dispatch('e');
      assert.deepEqual(m.activeStates, ['X']);
      const n = new Guards(recorder({ g2: true }).actions);
      n.start();
      n.dispatch('e');
      assert.deepEqual(n.activeStates, ['Y']);
    });
  }

  it('conflicting transitions of a state: the first enabled one in file order fires', async () => {
    const b = new ModelBuilder('Conflict');
    const s = b.state('S');
    const x = b.state('X');
    const y = b.state('Y');
    b.init(s);
    b.t(s, x, { triggers: ['e'], guard: 'a()' });
    b.t(s, y, { triggers: ['e'], guard: 'b()' });
    const { Conflict } = await load({ 'Conflict.fsm': b.model });
    const m = new Conflict(recorder({ a: true, b: true }).actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(m.activeStates, ['X']);
    const n = new Conflict(recorder({ b: true }).actions);
    n.start();
    n.dispatch('e');
    assert.deepEqual(n.activeStates, ['Y']);
  });

  it('one event in orthogonal regions: the transitions fire in region order; of two leaving the state, the first', async () => {
    const b = new ModelBuilder('Regions');
    const o = b.state('O', 'r_root', { exit: 'exitO()' }, 2);
    const a = b.state('A', 'O_r0');
    const bb = b.state('B', 'O_r1');
    const out1 = b.state('Out1');
    const out2 = b.state('Out2');
    b.init(o);
    b.init(a, 'O_r0');
    b.init(bb, 'O_r1');
    b.t(a, out1, { triggers: ['e'], guard: 'ga()', action: 'fa()' });
    b.t(bb, out2, { triggers: ['e'], guard: 'gb()', action: 'fb()' });
    const { Regions } = await load({ 'Regions.fsm': b.model });
    const rec = recorder({ ga: true, gb: true });
    const m = new Regions(rec.actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(rec.take(), ['ga', 'gb', 'exitO', 'fa']);
    assert.deepEqual(m.activeStates, ['Out1']);
  });

  it('simultaneous completion events: in the order their states completed, all before the next event', async () => {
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
    const { Completions } = await load({ 'Completions.fsm': b.model });
    const { rec, actions, box } = sender({ sendX: ['x'] });
    const m = (box.m = new Completions(actions));
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['sendX', 'ca', 'cb', 'xa', 'xb']);
  });

  it('order of events: first in, first out; an event sent from an action waits for its transition to end', async () => {
    const b = new ModelBuilder('Queue');
    const s = b.state('S');
    const t = b.state('T');
    const wrong = b.state('Wrong');
    b.init(s);
    b.t(s, t, { triggers: ['go'], action: 'sendAB()' });
    b.t(s, wrong, { triggers: ['a'] });
    b.t(t, t, { triggers: ['a'], kind: 'internal', action: 'fa()' });
    b.t(t, t, { triggers: ['b'], kind: 'internal', action: 'fb()' });
    b.t(t, t, { triggers: ['c'], kind: 'internal', action: 'fc()' });
    const { Queue } = await load({ 'Queue.fsm': b.model });
    const { rec, actions, box } = sender({ sendAB: ['a', 'b'], fa: ['c'] });
    const m = (box.m = new Queue(actions));
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['sendAB', 'fa', 'fb', 'fc']);
    assert.deepEqual(m.activeStates, ['T']);
  });

  it('deferred events: in arrival order, after the completion events, before the other waiting events', async () => {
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
    const { Deferred } = await load({ 'Deferred.fsm': b.model });
    const { rec, actions, box } = sender({ sendC: ['c'] });
    const m = (box.m = new Deferred(actions));
    m.start();
    m.dispatch('a');
    m.dispatch('b');
    assert.deepEqual(rec.take(), []);
    m.dispatch('done');
    assert.deepEqual(rec.take(), ['sendC', 'mid', 'fa', 'fb', 'fc']);
  });

  it("a state deferring an event has priority over an enclosing state's transition", async () => {
    const b = new ModelBuilder('Enclosing');
    const c = b.state('C', 'r_root', {}, 1);
    const s = b.state('S', 'C_r0', { deferrable: ['e'] });
    const s2 = b.state('S2', 'C_r0');
    const out = b.state('Out');
    b.init(c);
    b.init(s, 'C_r0');
    b.t(c, out, { triggers: ['e'] });
    b.t(s, s2, { triggers: ['next'] });
    const { Enclosing } = await load({ 'Enclosing.fsm': b.model });
    const m = new Enclosing(recorder().actions);
    m.start();
    m.dispatch('e');
    assert.deepEqual(m.activeStates, ['C', 'S']);
    m.dispatch('next'); // S2 doesn't defer e: C's transition takes it
    assert.deepEqual(m.activeStates, ['Out']);
  });

  it('orthogonal regions are entered, and left, in region order', async () => {
    const b = new ModelBuilder('Order');
    const idle = b.state('Idle');
    const p = b.state('P', 'r_root', { entry: 'enterP()', exit: 'exitP()' }, 2);
    const a = b.state('A', 'P_r0', { entry: 'enterA()', exit: 'exitA()' });
    const bb = b.state('B', 'P_r1', { entry: 'enterB()', exit: 'exitB()' });
    b.init(idle);
    b.init(a, 'P_r0');
    b.init(bb, 'P_r1');
    b.t(idle, p, { triggers: ['go'] });
    b.t(p, idle, { triggers: ['leave'] });
    const { Order } = await load({ 'Order.fsm': b.model });
    const rec = recorder();
    const m = new Order(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['enterP', 'enterA', 'enterB']);
    m.dispatch('leave');
    assert.deepEqual(rec.take(), ['exitA', 'exitB', 'exitP']);
  });

  it("fork: the branches' effects in file order, then the targets in region order", async () => {
    const b = new ModelBuilder('Fork');
    const idle = b.state('Idle');
    b.state('P', 'r_root', { entry: 'enterP()' }, 2);
    const a = b.state('A', 'P_r0', { entry: 'enterA()' });
    const bb = b.state('B', 'P_r1', { entry: 'enterB()' });
    const fork = b.vertex('fork');
    b.init(idle);
    b.t(idle, fork, { triggers: ['go'] });
    b.t(fork, bb, { action: 'toB()' });
    b.t(fork, a, { action: 'toA()' });
    const { Fork } = await load({ 'Fork.fsm': b.model });
    const rec = recorder();
    const m = new Fork(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['toB', 'toA', 'enterP', 'enterA', 'enterB']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'B']);
  });

  it('an entry point with several transitions works as a fork', async () => {
    const b = new ModelBuilder('EntryFork');
    const idle = b.state('Idle');
    const p = b.state('P', 'r_root', { entry: 'enterP()' }, 2);
    const a = b.state('A', 'P_r0', { entry: 'enterA()' });
    const bb = b.state('B', 'P_r1', { entry: 'enterB()' });
    const ep = b.vertex('entryPoint', p, { name: 'in' });
    b.init(idle);
    b.t(idle, ep, { triggers: ['go'] });
    b.t(ep, bb, { action: 'toB()' });
    b.t(ep, a, { action: 'toA()' });
    const { EntryFork } = await load({ 'EntryFork.fsm': b.model });
    const rec = recorder();
    const m = new EntryFork(rec.actions);
    m.start();
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['enterP', 'toB', 'toA', 'enterA', 'enterB']);
    assert.deepEqual(m.activeStates, ['P', 'A', 'B']);
  });

  it("protocol machines: a completion or time event transition's precondition selects it, as a guard, never a violation", async () => {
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
    const { Selects } = await load({ 'Selects.fsm': b.model });
    const rec = recorder();
    const clock = new FakeClock();
    const m = new Selects(rec.actions, { clock });
    m.start();
    m.dispatch('go'); // ok() is false: the completion transition is not taken
    assert.deepEqual(rec.take(), ['ok']);
    assert.deepEqual(m.activeStates, ['S2']);
    clock.fire(); // late() is false: the time event's transition is not taken
    assert.deepEqual(rec.take(), ['late']);
    assert.deepEqual(m.activeStates, ['S2']);
    m.dispatch('back');
    rec.conditions.ok = true;
    m.dispatch('go');
    assert.deepEqual(rec.take(), ['ok']);
    assert.deepEqual(m.activeStates, ['S3']);
  });

  it('protocol machines: deferred events, time events and completion transitions are no violation', async () => {
    const b = new ModelBuilder('Session', 'protocol');
    b.model.context = 'Session';
    const idle = b.state('Idle');
    const busy = b.state('Busy', 'r_root', { deferrable: ['open'] });
    const cooling = b.state('Cooling');
    b.init(idle);
    b.t(idle, busy, { triggers: ['open'] });
    b.t(busy, cooling, { triggers: ['after(1s)'] });
    b.t(cooling, idle);
    const { Session } = await load({ 'Session.fsm': b.model });
    const rec = recorder();
    const clock = new FakeClock();
    const m = new Session(rec.actions, { clock });
    m.start();
    m.dispatch('open');
    m.dispatch('open'); // deferred by Busy
    clock.fire(); // Busy -> Cooling -> Idle, then the deferred open
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['Busy']);
  });

  it('protocol machines: an event that no transition names, only deferred, is allowed in every state', async () => {
    const b = new ModelBuilder('Pinged', 'protocol');
    b.model.context = 'Pinged';
    const idle = b.state('Idle');
    const busy = b.state('Busy', 'r_root', { deferrable: ['ping'] });
    b.init(idle);
    b.t(idle, busy, { triggers: ['open'] });
    b.t(busy, idle, { triggers: ['close'] });
    const { Pinged } = await load({ 'Pinged.fsm': b.model });
    const rec = recorder();
    const m = new Pinged(rec.actions);
    m.start();
    m.dispatch('ping');
    m.dispatch('open');
    m.dispatch('ping'); // deferred
    m.dispatch('close'); // the deferred ping again, in Idle
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['Idle']);
  });

  it('protocol machines: after a false postcondition, the machine stays in the state it reached and goes on', async () => {
    const b = new ModelBuilder('Lamp', 'protocol');
    b.model.context = 'Lamp';
    const off = b.state('Off');
    const on = b.state('On');
    b.init(off);
    b.t(off, on, { triggers: ['press'], postcondition: 'isLit()' });
    b.t(on, off, { triggers: ['press'] });
    const { Lamp } = await load({ 'Lamp.fsm': b.model });
    const rec = recorder();
    const m = new Lamp(rec.actions);
    m.start();
    m.dispatch('press');
    assert.deepEqual(rec.take(), ['isLit', '!postcondition: Off -> On (press)']);
    assert.deepEqual(m.activeStates, ['On']);
    m.dispatch('press');
    assert.deepEqual(rec.take(), []);
    assert.deepEqual(m.activeStates, ['Off']);
  });
});

describe('tracing', () => {
  /** onTrace calls as `machine kind id`, recorded in `log`. */
  const tracer = (log: string[]) => ({ onTrace: (machine: string, kind: string, id: string) => log.push(`${machine} ${kind} ${id}`) });

  it('reports events, states entered and left, and every segment of the transitions taken', async () => {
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
    const { Traced } = await load({ 'Traced.fsm': b.model });
    const log: string[] = [];
    const rec = recorder();
    const m = new Traced(rec.actions, tracer(log));
    m.start();
    // Ids are derived from the names: the initial transition of the machine Traced.
    assert.deepEqual(log.splice(0), ['Traced transition Traced.initial#1', 'Traced enter S']);
    m.dispatch('e'); // g() false: the junction's else branch
    assert.deepEqual(log.splice(0), ['Traced event e', 'Traced exit S', 'Traced transition S#1', 'Traced transition junction1*#2', 'Traced enter Y']);
    m.dispatch('back');
    log.length = 0;
    rec.conditions.g = true;
    rec.conditions.h = true;
    m.dispatch('e'); // through the junction to the choice, then its h() branch
    assert.deepEqual(log.splice(0), ['Traced event e', 'Traced exit S', 'Traced transition S#1', 'Traced transition junction1*#1', 'Traced transition choice1*#1', 'Traced enter X']);
  });

  it('names a submachine by the submachine states leading to it', async () => {
    const { Order } = await load({ 'Order.fsm': example('Order.fsm'), 'Payment.fsm': example('Payment.fsm') });
    const log: string[] = [];
    const order = new Order(recorder().actions, tracer(log));
    order.start();
    order.dispatch('checkout');
    const lines = log.splice(0);
    assert.ok(lines.includes('Order event checkout'));
    assert.ok(lines.includes('Order enter Payment'));
    assert.ok(lines.some((l) => l.startsWith('Order.Payment enter ')));
    assert.ok(lines.indexOf('Order enter Payment') < lines.findIndex((l) => l.startsWith('Order.Payment enter ')));
    assert.ok(!lines.some((l) => l.startsWith('Payment ')));
  });

  it('is optional: machines run without onTrace', async () => {
    const { Order } = await load({ 'Order.fsm': example('Order.fsm'), 'Payment.fsm': example('Payment.fsm') });
    const order = new Order(recorder().actions);
    order.start();
    order.dispatch('checkout');
    assert.ok(order.isIn('Payment'));
  });
});

describe('code model: via', () => {
  const names = (via: { kind: string; name: string }[]) => via.map((v) => `${v.kind}:${v.name}`);

  /** P with regions A1 -a-> A2 and B1, S entered first, and the pseudostate `kind` 'p' with S -e-> p, [deep()] fork f into A2 and B1, [else] A2. */
  function waysInside(kind: 'junction' | 'choice') {
    const b = new ModelBuilder('Ways');
    b.state('P', 'r_root', {}, 2);
    b.state('A1', 'P_r0');
    b.state('A2', 'P_r0');
    b.state('B1', 'P_r1');
    b.state('S');
    b.init('S');
    b.init('A1', 'P_r0');
    b.init('B1', 'P_r1');
    b.t('A1', 'A2', { triggers: ['a'] });
    const p = b.vertex(kind, 'r_root', { name: 'p' });
    const f = b.vertex('fork', 'r_root', { name: 'f' });
    b.t('S', p, { triggers: ['e'] });
    b.t(p, f, { guard: 'deep()' });
    b.t(p, 'A2', { guard: 'else' });
    b.t(f, 'A2');
    b.t(f, 'B1');
    return codeModel(b.model);
  }

  it('a default entry through a fork adds nothing to the via of other transitions', async () => {
    const b = new ModelBuilder('ForkInit');
    b.state('P', 'r_root', {}, 2);
    b.state('A1', 'P_r0');
    b.state('A2', 'P_r0');
    b.state('B1', 'P_r1');
    b.state('X');
    b.init('A1', 'P_r0');
    b.init('B1', 'P_r1');
    const split = b.vertex('fork', 'r_root', { name: 'split' });
    b.t(b.vertex('initial'), split);
    b.t(split, 'A2');
    b.t(split, 'B1');
    b.t('P', 'X', { triggers: ['go'] });
    b.t('X', 'A2', { triggers: ['dive'] });
    const cm = await codeModel(b.model);
    assert.deepEqual(
      cm.transitions.map((t: any) => [t.label, names(t.via)]),
      [
        ['P -> X (go)', []],
        ['X -> A2 (dive)', []],
      ],
    );
  });

  it('each way through a junction has its own via', async () => {
    const cm = await waysInside('junction');
    assert.deepEqual(
      cm.transitions.filter((t: any) => t.label === 'S -> p (e)').map((t: any) => [t.name, names(t.via)]),
      [
        ['S_e_p_1', ['junction:p', 'fork:f']],
        ['S_e_p_2', ['junction:p']],
      ],
    );
  });

  it('a choice has the via of all its branches, and each branch its own', async () => {
    const cm = await waysInside('choice');
    const t = cm.transitions.find((x: any) => x.label === 'S -> p (e)')!;
    assert.deepEqual(names(t.via), ['choice:p', 'fork:f']);
    const choice = t.steps.find((s: any) => s.kind === 'choice');
    assert.ok(choice?.kind === 'choice');
    assert.deepEqual(
      choice.branches.map((br: any) => [br.isElse, names(br.via)]),
      [
        [false, ['fork:f']],
        [true, []],
      ],
    );
  });
});

describe('templates', () => {
  /** What a template writes for one machine with states A, B and C. */
  const written = async (template: string) => {
    const b = new ModelBuilder('M');
    b.init(b.state('A'));
    b.t('A', b.state('B'), { triggers: ['b'] });
    b.t('A', b.state('C'), { triggers: ['c'] });
    return (await generate({ 'M.fsm': b.model }, template)).files.map((f) => [f.path, f.content]);
  };

  it('front matter', async () => {
    const template = '---\nlang: cpp # comment\nguard:\n  prefix: "a_."\nkeywords: [signals, "slots"]\nlist:\n  - 1\n  - two\n---\n{% filter file("out.txt") %}{{ config | tojson }}{% endfilter %}';
    const [[, json]] = await written(template);
    assert.deepEqual(JSON.parse(json), { lang: 'cpp', guard: { prefix: 'a_.' }, keywords: ['signals', 'slots'], list: [1, 'two'] });
  });

  it('guards follow the language and keep precedence', async () => {
    const b = new ModelBuilder('G');
    b.init(b.state('A'));
    b.t('A', b.state('B'), { triggers: ['e'], guard: 'a() && !(b() || del())' });
    const guards = async (frontMatter: string, filter: string) => {
      const template = `---\n${frontMatter}\n---\n{% filter file("g.txt") %}{% for s in states %}{% for h in s.handlers %}{% for c in h.candidates %}{{ c.guard | ${filter} }}{% endfor %}{% endfor %}{% endfor %}{% endfilter %}`;
      return (await generate({ 'G.fsm': b.model }, template)).files[0].content;
    };
    assert.equal(await guards('lang: cpp', 'guard(prefix="a_.")'), 'a_.a() && !(a_.b() || a_.del())');
    assert.equal(await guards('lang: python', 'guard'), 'self.a() and not (self.b() or self.del_())');
    const none = (await generate({ 'M.fsm': new ModelBuilder('M').model }, '---\nlang: python\n---\n{% filter file("g.txt") %}{{ none | guard }}{% endfilter %}')).files;
    assert.equal(none[0].content, 'True');
  });

  it('one template writes many files', async () => {
    const template = '---\nlang: c\n---\n{% filter file(machine.name ~ ".h") %}\n// {{ machine.name | upper_snake }}\n{% endfilter %}\n{% filter file("impl.c") %}\n{% for s in states %}{{ s.name }};{% endfor %}\n{% endfilter %}\n';
    const b = new ModelBuilder('TrafficLight');
    b.init(b.state('Red'));
    assert.deepEqual((await generate({ 'TrafficLight.fsm': b.model }, template)).files.map((f) => [f.path, f.content]), [
      ['TrafficLight.h', '// TRAFFIC_LIGHT\n'],
      ['impl.c', 'Red;'],
    ]);
  });

  it('warn and error report issues; errors stop the generation', async () => {
    const b = new ModelBuilder('M');
    b.init(b.state('A'));
    const warned = await generate({ 'M.fsm': b.model }, '{% do warn("careful: ", machine.name, id="A") %}{% filter file("a") %}a{% endfilter %}');
    assert.deepEqual(warned.issues.map(({ id, severity, message }) => ({ id, severity, message })), [{ id: 'A', severity: 'warning', message: 'careful: M' }]);
    const failed = await run({ 'M.fsm': b.model }, '{% do error("no") %}{% filter file("a") %}a{% endfilter %}');
    assert.equal(failed.exitCode, 1);
    assert.deepEqual(failed.files, []);
    assert.deepEqual(failed.issues.map((i) => [i.severity, i.message]), [['error', 'no']]);
  });

  it('rejects file names outside the output folder', async () => {
    await assert.rejects(written('{% filter file("../x") %}{% endfilter %}'), /inside the output folder/);
    await assert.rejects(written('nothing'), /declares no files/);
  });
});
