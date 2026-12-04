/**
 * `npm run render -- <machine.fsm>…`: each machine drawn as the webview's PNG export, into `<machine>.png` beside it.
 * The machine is read with its layout file (when there is one) by fsm-editor-common, and the machines its submachine
 * states use are read from their paths, as the extension reads them. Bundled and run by scripts/render.mjs.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readMachine } from '../../src/common';
import { FsmModel } from '../../src/model';
import './harness';
import { Webview, closeBrowser } from './webview';

function read(file: string): FsmModel {
  const layout = `${file}.layout`;
  const r = readMachine(readFileSync(file, 'utf8'), existsSync(layout) ? readFileSync(layout, 'utf8') : undefined);
  if ('problems' in r) throw new Error(`${file}: ${r.problems.map((p) => p.message).join('; ')}`);
  return r.model;
}

async function render(file: string): Promise<string> {
  const model = read(file);
  const machines: Record<string, FsmModel> = {};
  for (const href of new Set(model.vertices.map((v) => v.submachine).filter((h): h is string => !!h))) {
    const path = join(dirname(file), href);
    if (existsSync(path)) machines[href] = read(path);
  }
  const view = await Webview.open(model, { machines });
  try {
    const out = file.replace(/\.fsm$/, '') + '.png';
    writeFileSync(out, Buffer.from(await view.png(), 'base64'));
    return out;
  } finally {
    await view.close();
  }
}

async function main(): Promise<void> {
  const files = process.argv.slice(2);
  if (!files.length || files.some((f) => !f.endsWith('.fsm'))) {
    console.error('Usage: npm run render -- <machine.fsm>…');
    process.exitCode = 2;
    return;
  }
  try {
    for (const f of files) console.log(`wrote ${await render(resolve(f))}`);
  } finally {
    await closeBrowser();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
