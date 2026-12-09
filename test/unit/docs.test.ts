/**
 * docs/UML-CONFORMANCE.md and docs/conformance/ are a copy of fsm-cli's, of the version fsm-editor-common pins
 * (common/docs, from `npm run build:common` or the release): compared byte for byte. `FSM_UPDATE_DOCS=1 npm run
 * test:unit` rewrites the copy.
 */
import assert from 'node:assert/strict';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { root } from './harness';

/** The files of `dir` and its subfolders, as paths relative to it. */
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1).replaceAll('\\', '/'))
    .sort();
}

it("docs/UML-CONFORMANCE.md and docs/conformance are fsm-cli's, byte for byte", () => {
  const source = join(root, 'common/docs');
  const copy = join(root, 'docs');
  assert.ok(existsSync(join(source, 'UML-CONFORMANCE.md')), 'common/docs: run npm run build:common');
  if (process.env.FSM_UPDATE_DOCS) {
    rmSync(join(copy, 'conformance'), { recursive: true, force: true });
    cpSync(join(source, 'UML-CONFORMANCE.md'), join(copy, 'UML-CONFORMANCE.md'));
    cpSync(join(source, 'conformance'), join(copy, 'conformance'), { recursive: true });
  }
  const expected = ['UML-CONFORMANCE.md', ...files(join(source, 'conformance')).map((f) => `conformance/${f}`)];
  const actual = [
    ...(existsSync(join(copy, 'UML-CONFORMANCE.md')) ? ['UML-CONFORMANCE.md'] : []),
    ...files(join(copy, 'conformance')).map((f) => `conformance/${f}`),
  ];
  assert.deepEqual(actual, expected, 'docs/ lists other files than fsm-cli has (FSM_UPDATE_DOCS=1 copies them)');
  const differ = expected.filter((f) => !readFileSync(join(source, f)).equals(readFileSync(join(copy, f))));
  assert.deepEqual(differ, [], 'docs/ differs from fsm-cli (FSM_UPDATE_DOCS=1 copies it)');
});
