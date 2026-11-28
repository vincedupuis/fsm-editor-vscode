/**
 * The two bundled templates against each other: random machines the validator accepts (randomMachines.ts) are
 * generated with ts.jinja and with sml.jinja, and driven with the same random script (events, timers, ends of do
 * activities, guard values). After every step, both must have called the same actions and conditions, in the same
 * order, and have the same active states. A difference is a bug in one template, or a choice UML leaves open that
 * they make differently.
 *
 * The C++ needs the toolchain of sml.test.ts; without it the test is skipped, except in CI. FSM_DIFF=<count> runs that
 * many seeds (default 150). A failure names its seed, the step, both outputs and the machines' files.
 */
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { it } from 'node:test';
import { FsmModel } from '../../src/model';
import { Case, build, generateSml, play, toolchain } from './cpp';
import { FakeClock, bundled, fileOf, load, recorder, run } from './harness';
import { CONDITIONS, EVENTS, machines, random } from './randomMachines';

/** Operations run on each machine. */
const OPERATIONS = 40;

interface Compared {
  seed: number;
  models: FsmModel[];
  /** The driver's script, with what the TypeScript gave as the expected answers. */
  script: string[];
}

/** Runs the script of `seed` on the TypeScript; returns it as the C++ driver's script, or why it couldn't run. */
async function typescript(models: FsmModel[], seed: number): Promise<string[] | string> {
  const main = models[0];
  const classes = await load(Object.fromEntries(models.map((m) => [`${m.name}.fsm`, m])));
  const rec = recorder();
  const clock = new FakeClock();
  const m = new classes[main.name](rec.actions, { clock });
  const r = random(seed ^ 0x2545f491);
  const own = (x: FsmModel) => [...new Set(x.vertices.flatMap((v) => (v.doActivity ? [v.doActivity.replace('()', '')] : [])))];
  const activities = [
    ...own(main),
    ...main.vertices.flatMap((v) => {
      const sub = models.find((x) => v.submachine === `${x.name}.fsm`);
      return sub ? own(sub).map((a) => `${v.name}.${a}`) : [];
    }),
  ];
  // The events of the machine and of the submachines it uses.
  const used = models.filter((x, i) => i === 0 || main.vertices.some((v) => v.submachine === `${x.name}.fsm`));
  const events = [...new Set(used.flatMap((x) => x.transitions.flatMap((t) => t.triggers)).filter((e) => EVENTS.includes(e)))];
  const script: string[] = [];
  const step = (command: string, f: () => void) => {
    script.push(command);
    f();
    script.push(`take => ${rec.take().join(',')}`, `active => ${m.activeStates.join(',')}`);
  };
  try {
    step('start', () => m.start());
    for (let i = 0; i < OPERATIONS; i++) {
      const op = r.int(10);
      if (op < 5 && events.length) {
        const e = r.pick(events);
        step(`e ${e}`, () => m.dispatch(e));
      } else if (op < 7) step('fire', () => clock.fire());
      else if (op < 8 && activities.length) {
        const a = r.pick(activities);
        // The C++ enum names a submachine's activity with _ (Run_work for Run.work).
        step(`done ${a.replace(/\./g, '_')}`, () => m.activityDone(a));
      } else {
        const g = r.pick(CONDITIONS);
        rec.conditions[g] = !rec.conditions[g];
        script.push(`set ${g} ${rec.conditions[g] ? 1 : 0}`);
      }
    }
  } catch (e) {
    return `the TypeScript threw: ${(e as Error).message} after ${script.filter((s) => !s.includes(' => ')).join('; ')}`;
  }
  return script;
}

it('the TypeScript and C++ templates do the same with every machine the validator accepts', { timeout: 1_200_000 }, async (t) => {
  const tools = await toolchain();
  if (typeof tools === 'string') {
    if (process.env.CI) throw new Error(`The comparison with the C++ cannot run in CI: ${tools}`);
    return t.skip(tools);
  }
  const count = Number(process.env.FSM_DIFF ?? 150);
  const template = bundled('ts');
  const failures: string[] = [];
  const compared: Compared[] = [];
  let refused = 0;
  for (let seed = 1; seed <= count; seed++) {
    const models = machines(seed);
    const files = Object.fromEntries(models.map((m) => [`${m.name}.fsm`, m]));
    if ((await run(files, template, 'ts.jinja')).exitCode !== 0) continue;
    // What Boost.SML can't run, the template refuses with an error.
    if (!(await generateSml(files).then(() => true, () => false))) {
      refused++;
      continue;
    }
    const script = await typescript(models, seed);
    if (typeof script === 'string') failures.push(`seed ${seed}: ${script}\n${models.map((m) => fileOf(m)).join('\n')}`);
    else compared.push({ seed, models, script });
  }
  t.diagnostic(`of ${count} seeds, ${compared.length} machines compared, ${refused} refused by sml.jinja`);
  assert.ok(compared.length > 0, 'no machine to compare: the generator needs tuning');
  const cases: Case[] = compared.map((c) => ({ machines: Object.fromEntries(c.models.map((m) => [`${m.name}.fsm`, m])) }));
  const exe = await build(cases, tools);
  try {
    for (const c of compared) {
      const { actual, expected } = play(exe, c.models[0].name, c.script);
      const at = expected.findIndex((e, i) => actual[i] !== e);
      if (at < 0 && actual.length === expected.length) continue;
      // The commands up to the one whose answer differs (each command but set has two answers: take, active).
      const index = at < 0 ? expected.length : at;
      const commands: string[] = [];
      let answers = 0;
      for (const line of c.script) {
        if (line.includes(' => ')) {
          if (answers++ === index) break;
        } else commands.push(line);
      }
      failures.push(
        `seed ${c.seed}: after ${commands.join('; ')}\n` +
          `  TypeScript: ${expected[index] ?? '(nothing)'}\n  C++:        ${actual[index] ?? '(nothing)'}\n` +
          `${c.models.map((m) => fileOf(m)).join('\n')}`,
      );
    }
  } finally {
    rmSync(dirname(exe), { recursive: true, force: true });
  }
  assert.deepEqual(failures, []);
});
