/**
 * Random machines against the rule "no run-time surprises": every machine the validator accepts must run without
 * throwing or getting stuck in a run-to-completion step, and a behavioral machine (or submachine) without reporting a
 * constraint violation (it has none to report; a protocol machine reports the events it doesn't allow, as it should).
 * Machines are built from a seed (randomMachines.ts); the ones with errors are dropped, and the others are generated
 * with ts.jinja, started by default or at their own entry point, and driven with random events, timers (all of them,
 * or the next ones), ends of do activities and guard values.
 *
 * FSM_FUZZ=<count> runs that many seeds (default 300). A failure names its seed and holds the machines' files.
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { FsmModel, machineName } from '../../src/model';
import { FakeClock, bundled, fileOf, load, run } from './harness';
import { CONDITIONS, activitiesOf, eventsOf, hasEntry, machines, random } from './randomMachines';

/** Trace calls allowed in one call of the machine before it counts as stuck. */
const STEP_LIMIT = 20_000;
/** Operations run on each machine. */
const OPERATIONS = 60;

class Stuck extends Error {}

/** Runs the accepted machines; returns what went wrong, if anything. */
async function drive(models: FsmModel[], seed: number): Promise<string | undefined> {
  const main = models[0];
  const classes = await load(Object.fromEntries(models.map((m) => [`${machineName(m)}.fsm`, m])));
  const Machine = classes[machineName(main)];
  const r = random(seed ^ 0x5bd1e995);
  const conditions: Record<string, boolean> = {};
  const log: string[] = [];
  let traces = 0;
  // A submachine state's actions answer the same conditions; only a behavioral machine's constraint violations count.
  const make = (x: FsmModel): any =>
    new Proxy(
      {},
      {
        get: (_, name) => {
          if (typeof name !== 'string' || name === 'then') return undefined;
          if (name === 'submachines')
            return new Proxy(
              {},
              {
                get: (__, state) => {
                  const v = x.vertices.find((y) => y.name === state && y.submachine);
                  return make(models.find((m) => v?.submachine === `${machineName(m)}.fsm`) ?? x);
                },
              },
            );
          if (name === 'onConstraintViolation')
            return (kind: string, element: string) => {
              if (x.kind === 'behavioral') log.push(`!${kind}: ${element} (${machineName(x)})`);
            };
          return () => (CONDITIONS.includes(name) ? !!conditions[name] : undefined);
        },
      },
    );
  const actions = make(main);
  const clock = new FakeClock();
  const m = new Machine(actions, {
    clock,
    onTrace: () => {
      if (++traces > STEP_LIMIT) throw new Stuck(`more than ${STEP_LIMIT} steps in one call`);
    },
  });
  const events = eventsOf(models);
  const activities = activitiesOf(models);
  const steps: string[] = [];
  const step = (what: string, f: () => void) => {
    steps.push(what);
    traces = 0;
    f();
  };
  try {
    if (hasEntry(models) && r.chance(0.5)) step('startAt p_in', () => m.startAt('p_in'));
    else step('start', () => m.start());
    for (let i = 0; i < OPERATIONS && !m.isTerminated && !m.isFinished; i++) {
      const op = r.int(10);
      if (op < 5 && events.length) {
        const e = r.pick(events);
        step(`dispatch ${e}`, () => m.dispatch(e));
      } else if (op < 6) step('fire timers', () => clock.fire());
      else if (op < 7) step('fire the next timers', () => clock.fireNext());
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
  const accepted = { behavioral: 0, protocol: 0, submachines: 0 };
  for (let seed = 1; seed <= count; seed++) {
    const models = machines(seed);
    const files = () => models.map((m) => fileOf(m)).join('\n');
    let response;
    try {
      response = await run(Object.fromEntries(models.map((m) => [`${machineName(m)}.fsm`, m])), template, 'ts.jinja');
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
