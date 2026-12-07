// Draws machines as Export as PNG does: bundles test/unit/render.ts (fsm-cli's SVG, drawn by the unit tests' webview
// in headless Chromium) with esbuild, then runs it. Usage: npm run render -- <machine.fsm>…
import * as esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'out/test/unit/render.js');

await esbuild.build({
  entryPoints: [join(root, 'test/unit/render.ts')],
  outfile: out,
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  sourcemap: true,
  external: ['esbuild', 'playwright'],
  logLevel: 'warning',
});

// Paths are taken from where npm was run (INIT_CWD), not from the package folder npm runs scripts in.
const result = spawnSync(process.execPath, ['--enable-source-maps', out, ...process.argv.slice(2)], { stdio: 'inherit', cwd: process.env.INIT_CWD ?? process.cwd() });
process.exitCode = result.status ?? 1;
