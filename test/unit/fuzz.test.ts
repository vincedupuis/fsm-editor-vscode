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
import { FakeClock, bundled, fileOf, load, run } from './harness';
import { CONDITIONS, EVENTS, machines, random } from './randomMachines';

/** Trace calls allowed in one call of the machine before it counts as stuck. */
const STEP_LIMIT = 20_000;
/** Operations run on each machine. */
const OPERATIONS = 60;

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
  // The events of the machine and of the submachines it uses.
  const used = models.filter((x, i) => i === 0 || main.vertices.some((v) => v.submachine === `${x.name}.fsm`));
  const events = [...new Set(used.flatMap((x) => x.transitions.flatMap((t) => t.triggers)).filter((e) => EVENTS.includes(e)))];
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
