import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { FsmModel, topState } from '../../src/model';
import { writeMachine } from '../../src/common';
import { ModelBuilder, bundled, fileOf, generate, root } from './harness';

/** The model hashes of files (name → text), as fsm-cli computes them (`machine.modelHash` in templates). */
async function hashes(files: Record<string, string>): Promise<Record<string, string>> {
  const r = await generate(files, '{% filter file(machine.name ~ ".hash") %}{{ machine.modelHash }}{% endfilter %}');
  for (const f of r.files) {
    assert.equal(f.modelHash, f.content);
    assert.match(f.content, /^[0-9a-f]{16}$/);
  }
  return Object.fromEntries(r.files.map((f) => [f.source, f.content]));
}

const hashOf = async (text: string) => (await hashes({ 'Hash.fsm': text }))['Hash.fsm'];

function machine(): FsmModel {
  const b = new ModelBuilder('Hash');
  b.state('A', 'r_root', { entry: 'a()' });
  b.state('B', 'r_root', { x: 200, w: 300, h: 200 }, 2);
  b.state('C', 'B_r0');
  b.init('C', 'B_r0');
  b.init('A');
  b.t('A', 'B', { triggers: ['go'], guard: 'ok()' });
  b.t('B', 'A', { triggers: ['after(1s)'], action: 'e()' });
  b.t('A', 'A', { triggers: ['tick'] });
  b.vertex('comment', 'r_root', { id: 'n1', text: 'a <note> & "quotes"', anchors: ['A'] });
  b.model.documentation = 'Doc';
  return writeMachine(b.model).model;
}

/** The transition A -go-> B. */
const go = (m: FsmModel) => m.transitions.find((t) => t.triggers.includes('go'))!;

describe('model hash', () => {
  it('is not stored in the file', () => {
    assert.doesNotMatch(fileOf(machine()), /modelHash|"hash"/);
  });

  it('ignores the layout, which is another file', async () => {
    const base = machine();
    const changes: [string, (m: FsmModel) => void][] = [
      ['position', (m) => (m.vertices[0].x += 50)],
      ['bend point', (m) => (go(m).points = [{ x: 10, y: 400 }])],
      ['color', (m) => ((m.vertices[0].color = '#ff0000'), (go(m).itemColors = { guard: '#00ff00' }))],
      ['region layout', (m) => (m.vertices.find((v) => v.name === 'B')!.regionLayout = 'horizontal')],
    ];
    for (const [what, change] of changes) {
      const m = structuredClone(base);
      change(m);
      assert.notEqual(writeMachine(m).layoutText, writeMachine(base).layoutText, what);
      assert.equal(writeMachine(m).modelText, writeMachine(base).modelText, what);
    }
    assert.ok(await hashOf(fileOf(base)));
  });

  it('changes with the model', async () => {
    const base = machine();
    const hashes = new Set([await hashOf(fileOf(base))]);
    const changes: [string, (m: FsmModel) => void][] = [
      ['name', (m) => (m.vertices.find((v) => v.name === 'A')!.name = 'A2')],
      ['entry', (m) => (m.vertices.find((v) => v.name === 'A')!.entry = 'b()')],
      ['guard', (m) => (go(m).guard = '!ok()')],
      ['trigger', (m) => (go(m).triggers = ['go', 'run'])],
      ['transition kind', (m) => (m.transitions.find((t) => t.triggers.includes('tick'))!.kind = 'internal')],
      ['stereotype', (m) => (m.vertices.find((v) => v.name === 'A')!.stereotype = 'Critical')],
      ['note', (m) => (m.vertices.find((v) => v.id === 'n1')!.text = 'other')],
      ['documentation', (m) => (m.documentation = 'Other doc')],
      ['machine name', (m) => (topState(m).name = 'Hash2')],
    ];
    for (const [what, change] of changes) {
      const m = structuredClone(base);
      change(m);
      const hash = await hashOf(fileOf(m));
      assert.ok(!hashes.has(hash), what);
      hashes.add(hash);
    }
  });

  it('ignores the formatting: line ends, indentation, field order, escapes and $schema', async () => {
    const text = fileOf(machine());
    const hash = await hashOf(text);
    assert.equal(await hashOf(text.replace(/\n/g, '\r\n')), hash);
    assert.equal(await hashOf(JSON.stringify(JSON.parse(text))), hash);
    assert.equal(await hashOf(text.replace('"version": 1,\n  "name": "Hash",', '"name": "Hash",\n  "version": 1,')), hash);
    assert.equal(await hashOf(text.replace('"name": "Hash"', '"name": "\\u0048ash"')), hash);
    assert.equal(await hashOf(text.replace('{\n', '{\n  "$schema": "fsm.schema.json",\n')), hash);
  });
});

describe('model hash in generated code', () => {
  it('heads every file of a machine with the hash of its own file', async () => {
    const files = Object.fromEntries(['Order.fsm', 'Payment.fsm'].map((f) => [f, readFileSync(join(root, 'examples', f), 'utf8')]));
    const result = await generate(files, bundled('ts'), 'ts.jinja');
    const hashOfFile = await hashes(files);
    assert.equal(result.files.length, 4);
    for (const f of result.files) {
      const source = f.path.startsWith('Order') ? 'Order.fsm' : 'Payment.fsm';
      const hash = hashOfFile[source];
      assert.equal(f.source, source);
      assert.equal(f.modelHash, hash);
      assert.ok(f.content.startsWith(`// Generated by fsm from ${source} (model hash ${hash}).\n`), f.path);
    }
  });
});
