/**
 * Test helpers: build models in code, generate code for them with fsm-cli's code
 * generator in fsm-editor-common's WebAssembly module (common/common.wasm, as the
 * extension does) and the bundled templates (common/templates/ts.jinja), bundle
 * and load the TypeScript, and record what the machines call.
 */
import * as esbuild from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FsmFile, FsmIssue, FsmResponse, derivedIds, generate as generateWith, initCommon, writeMachine } from '../../src/common';
import { FsmModel, Transition, Vertex, VertexType, machineName, topState } from '../../src/model';

export const root = resolve(__dirname, '../../..');

const wasm = join(root, 'common/common.wasm');
if (!existsSync(wasm)) throw new Error('common/common.wasm is missing: build it with npm run build:common (see README.md, Development).');
initCommon(readFileSync(wasm));

/** A model's file text, as the editor writes it (generated names for what has none). */
export function fileOf(model: FsmModel): string {
  return writeMachine(JSON.parse(JSON.stringify(model)) as FsmModel).modelText;
}

/** The id fsm-cli gives the element `id` of `model` (in problems, the code model and traces): see derivedIds. */
export function idOf(model: FsmModel, id: string): string {
  return derivedIds(model).get(id) ?? id;
}

/** The module's response for `machines` (file name → model or file text), all generated, in a folder /m. */
export async function run(machines: Record<string, FsmModel | string>, template: string, templateName = 'test.jinja'): Promise<FsmResponse> {
  const files: Record<string, string> = {};
  for (const [name, m] of Object.entries(machines)) files[`/m/${name}`] = typeof m === 'string' ? m : fileOf(m);
  return generateWith({ cwd: '/m', files, generate: Object.keys(machines), template, templateName });
}

/** A failed generation: the module's error, with the problems it reported. */
export class GenerateFailure extends Error {
  constructor(readonly response: FsmResponse) {
    super([response.error ?? `exit code ${response.exitCode}`, ...response.issues.map((i) => `  ${i.file}:${i.line}: ${i.severity}: ${i.message}`)].join('\n'));
  }

  get issues(): FsmIssue[] {
    return this.response.issues;
  }
}

/** Generates `machines` with a template's text; throws GenerateFailure when nothing is generated. */
export async function generate(machines: Record<string, FsmModel | string>, template: string, templateName?: string): Promise<{ files: FsmFile[]; issues: FsmIssue[] }> {
  const r = await run(machines, template, templateName);
  if (r.exitCode !== 0) throw new GenerateFailure(r);
  return r;
}

/** A bundled template's text (common/templates/<name>.jinja). */
export const bundled = (name: 'ts' | 'sml') => readFileSync(join(root, 'common/templates', `${name}.jinja`), 'utf8');

/** Template printing the code model of each machine as JSON, in <machine>.json: the keys of the code model. */
const DUMP = `{% filter file(machine.name ~ ".json") %}{{ {"machine": machine, "regions": regions, "topRegions": topRegions, "states": states, "events": events, "timers": timers, "signals": signals, "actions": actions, "conditions": conditions, "activities": activities, "transitions": transitions, "submachines": submachines, "entryPoints": entryPoints, "exitPoints": exitPoints, "start": start, "invariants": invariants, "features": features, "tables": tables} | tojson }}{% endfilter %}`;

/** The code model of a machine, as templates see it. */
export async function codeModel(model: FsmModel): Promise<any> {
  const { files } = await generate({ [`${machineName(model)}.fsm`]: model }, DUMP);
  return JSON.parse(files[0].content);
}

/** Builds an FsmModel in code, its top state (`top`) with one region, `r_root`; every method returns the new element's id. */
export class ModelBuilder {
  readonly model: FsmModel;
  private n = 0;

  constructor(name: string, kind: 'behavioral' | 'protocol' = 'behavioral') {
    const top: Vertex = { id: 'top', type: 'state', name, parent: '', x: 0, y: 0, w: 10, h: 10, regions: [{ id: 'r_root', name: '' }] };
    this.model = { version: 1, kind, documentation: '', vertices: [top], transitions: [] };
  }

  /** The machine's top state. */
  get top(): Vertex {
    return topState(this.model);
  }

  /** A vertex; an entry or exit point in a region of the top state is on its border, the machine's own. */
  vertex(type: VertexType, parent = 'r_root', extra: Partial<Vertex> = {}): string {
    const id = extra.id ?? `v${++this.n}`;
    if ((type === 'entryPoint' || type === 'exitPoint') && this.top.regions!.some((r) => r.id === parent)) parent = 'top';
    this.model.vertices.push({ id, type, name: '', parent, x: 0, y: 0, w: 10, h: 10, regions: [], ...extra });
    return id;
  }

  /** A state; `regions` > 0 makes it composite, with region ids `<id>_r0`, `<id>_r1`, ... */
  state(name: string, parent = 'r_root', extra: Partial<Vertex> = {}, regions = 0): string {
    const id = extra.id ?? name;
    const regs = Array.from({ length: regions }, (_, i) => ({ id: `${id}_r${i}`, name: '' }));
    return this.vertex('state', parent, { id, name, regions: regs, ...extra });
  }

  t(source: string, target: string, extra: Partial<Transition> = {}): string {
    const id = extra.id ?? `t${++this.n}`;
    // UML: a transition leaving an entry point is local, as the editor draws it.
    const kind = this.model.vertices.find((v) => v.id === source)?.type === 'entryPoint' ? 'local' : 'external';
    this.model.transitions.push({ id, source, target, kind, triggers: [], guard: '', action: '', ...extra });
    return id;
  }

  /** Initial pseudostate of `region` targeting `target`. */
  init(target: string, region = 'r_root'): void {
    this.t(this.vertex('initial', region), target);
  }
}

/** Generates TypeScript for `machines` (file name → model or file text) and loads the machine classes. */
export async function load(machines: Record<string, FsmModel | string>): Promise<Record<string, any>> {
  const result = await generate(machines, bundled('ts'), 'ts.jinja');
  const dir = mkdtempSync(join(tmpdir(), 'fsm-codegen-'));
  try {
    for (const f of result.files) writeFileSync(join(dir, f.path), f.content);
    const names = result.files.filter((f) => !f.path.includes('Actions')).map((f) => f.path.replace(/\.ts$/, ''));
    writeFileSync(join(dir, 'index.ts'), names.map((n) => `export { ${n} } from './${n}';`).join('\n'));
    const out = join(dir, 'bundle.js');
    await esbuild.build({ entryPoints: [join(dir, 'index.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
    const mod = { exports: {} as Record<string, any> };
    new Function('module', 'exports', 'require', readFileSync(out, 'utf8'))(mod, mod.exports, require);
    return mod.exports;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Actions that record every call; conditions return the given values (false by default). */
export function recorder(conditions: Record<string, boolean> = {}) {
  const log: string[] = [];
  const make = (prefix: string): any =>
    new Proxy(
      {},
      {
        get: (_, name) => {
          if (typeof name !== 'string' || name === 'then') return undefined;
          if (name === 'submachines') return new Proxy({}, { get: (__, sub) => make(`${prefix}${String(sub)}.`) });
          if (name === 'onConstraintViolation') return (kind: string, element: string) => log.push(`!${kind}: ${element}`);
          return () => {
            log.push(prefix + name);
            return !!conditions[name];
          };
        },
      },
    );
  return {
    actions: make(''),
    conditions,
    /** The calls recorded since the last take(). */
    take(): string[] {
      return log.splice(0);
    },
  };
}

export class FakeClock {
  private next = 1;
  readonly timers = new Map<number, { callback: () => void; ms: number }>();

  setTimeout(callback: () => void, ms: number): unknown {
    const id = this.next++;
    this.timers.set(id, { callback, ms });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  /** Durations of the pending timers. */
  get pending(): number[] {
    return [...this.timers.values()].map((t) => t.ms);
  }

  /** Fires every pending timer. */
  fire(): void {
    const list = [...this.timers.values()];
    this.timers.clear();
    for (const t of list) t.callback();
  }

  /** Fires the pending timers of the shortest delay, in the order they were started. */
  fireNext(): void {
    const least = Math.min(...this.pending);
    const due = [...this.timers].filter(([, t]) => t.ms === least);
    for (const [id] of due) this.timers.delete(id);
    for (const [, t] of due) t.callback();
  }
}
