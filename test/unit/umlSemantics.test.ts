/**
 * The UML semantics list (test/uml-semantics.md) against the code generation tests: every rule names, for each
 * template, tests of codegen.test.ts (TypeScript) and sml.test.ts (C++) that exist, or says why it has none; and
 * against docs/UML-CONFORMANCE.md (fsm-cli's): every point of its "Not defined by UML" is a rule of the list's "Where
 * UML leaves the semantics undefined".
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { root } from './harness';

/** The titles of a test file's `it(…)` calls, as patterns: a template literal's `${…}` matches any text. */
function titles(file: string): RegExp[] {
  const source = readFileSync(join(root, 'test/unit', file), 'utf8');
  const out: RegExp[] = [];
  for (const m of source.matchAll(/\bit\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`[^`]*`)/g)) {
    const literal = m[1];
    const text = literal.slice(1, -1).replace(/\\(.)/g, '$1');
    const parts = literal.startsWith('`') ? text.split(/\$\{[^}]*\}/) : [text];
    out.push(new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`));
  }
  return out;
}

it('every rule of test/uml-semantics.md names existing tests for both templates', () => {
  const files = { TypeScript: titles('codegen.test.ts'), 'C++': titles('sml.test.ts') };
  const lines = readFileSync(join(root, 'test/uml-semantics.md'), 'utf8').split(/\r?\n/);
  const problems: string[] = [];
  let rule = '';
  let named: Record<string, number> = {};
  const close = () => {
    if (!rule) return;
    for (const template of Object.keys(files)) if (!named[template]) problems.push(`${rule}: no ${template} line`);
  };
  for (const line of lines) {
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading || /^#{1,2}\s/.test(line)) {
      close();
      rule = heading?.[1] ?? '';
      named = {};
      continue;
    }
    const item = /^- ([^:]+): (.+)$/.exec(line);
    if (!rule || !item) continue;
    const [, template, title] = item;
    const patterns = files[template as keyof typeof files];
    if (!patterns) {
      problems.push(`${rule}: unknown template '${template}'`);
      continue;
    }
    named[template] = (named[template] ?? 0) + 1;
    if (/^not applicable: \S/.test(title)) continue;
    if (!patterns.some((p) => p.test(title))) problems.push(`${rule}: no ${template} test '${title}'`);
  }
  close();
  assert.ok(lines.some((l) => /^###\s/.test(l)), 'test/uml-semantics.md has rules');
  assert.deepEqual(problems, []);
});

/** The `###` headings of a markdown file's `##` section `section`. */
function headings(file: string, section: string): string[] {
  const out: string[] = [];
  let inside = false;
  for (const line of readFileSync(join(root, file), 'utf8').split(/\r?\n/)) {
    if (/^##\s/.test(line)) inside = line.replace(/^##\s+/, '').trim() === section;
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (inside && heading) out.push(heading[1]);
  }
  return out;
}

it('every point of UML-CONFORMANCE.md\'s "Not defined by UML" is a rule of test/uml-semantics.md', () => {
  const points = headings('docs/UML-CONFORMANCE.md', 'Not defined by UML');
  const rules = headings('test/uml-semantics.md', 'Where UML leaves the semantics undefined');
  assert.ok(points.length > 0, 'docs/UML-CONFORMANCE.md has points not defined by UML');
  assert.deepEqual(
    points.filter((p) => !rules.includes(p)),
    [],
    'missing from test/uml-semantics.md, "Where UML leaves the semantics undefined"',
  );
});
