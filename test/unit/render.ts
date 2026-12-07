/**
 * `npm run render -- <machine.fsm>…`: each machine drawn as Export as PNG draws it, into `<machine>.png` beside it:
 * read with its layout file (when there is one) by fsm-editor-common, drawn by fsm-cli (`renderSvg`), with its font,
 * as a PNG by the unit tests' webview, in headless Chromium. Bundled and run by scripts/render.mjs.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readMachine, renderSvg } from '../../src/common';
import { FONT_FILES, fontStyle, withFont } from '../../src/exportFont';
import { root } from './harness';
import { Webview, closeBrowser } from './webview';

async function render(file: string, font: string): Promise<string> {
  const layout = `${file}.layout`;
  const r = readMachine(readFileSync(file, 'utf8'), existsSync(layout) ? readFileSync(layout, 'utf8') : undefined);
  if ('problems' in r) throw new Error(`${file}: ${r.problems.map((p) => p.message).join('; ')}`);
  const view = await Webview.open(r.model);
  try {
    const out = file.replace(/\.fsm$/, '') + '.png';
    writeFileSync(out, Buffer.from(await view.png(withFont(renderSvg(r.model), font)), 'base64'));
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
  const font = fontStyle(FONT_FILES.map(({ file }) => readFileSync(join(root, 'common/fonts', file))));
  try {
    for (const f of files) console.log(`wrote ${await render(resolve(f), font)}`);
  } finally {
    await closeBrowser();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
