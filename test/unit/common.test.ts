/**
 * fsm-editor-common through this extension's client (src/common.ts): its interface's cases (common/api-cases, the
 * requests and the answers its own tests check) give the same answers here, and the examples are written back as
 * they are. The format, validation, the grammar, comparing and merging are tested in fsm-editor-common itself.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { atOnce, call, compareModels, keysOf, load, readMachine, renderSvg, submachineSummaries, validate, writeMachine } from '../../src/common';
import { root } from './harness';

/** Numbers as written by either side (2000 and 2000.0 alike), objects without order. */
const norm = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, norm(x)])) : v;

describe('fsm-editor-common', () => {
  it('answers its interface cases as its own tests do', () => {
    const lines = readFileSync(join(root, 'common/api-cases/cases.jsonl'), 'utf8').trim().split('\n');
    assert.ok(lines.length > 30);
    for (const line of lines) {
      const { request, answer } = JSON.parse(line);
      let got: { result?: unknown; error?: string };
      try {
        got = { result: call(request.fn, request.args ?? {}) };
      } catch (e) {
        got = { error: (e as Error).message };
      }
      if ('error' in answer) assert.equal(got.error, answer.error, request.fn);
      else assert.deepEqual(norm(got.result), norm(answer.result), request.fn);
    }
  });

  it('writes the examples back as they are', () => {
    for (const name of ['MediaPlayer', 'Order', 'Payment']) {
      const text = readFileSync(join(root, 'examples', `${name}.fsm`), 'utf8');
      const layout = readFileSync(join(root, 'examples', `${name}.fsm.layout`), 'utf8');
      const read = readMachine(text, layout);
      if ('problems' in read) throw new Error(JSON.stringify(read.problems));
      const w = writeMachine(read.model);
      assert.equal(w.modelText, text, name);
      assert.equal(w.layoutText, layout, name);
      assert.equal(w.model, read.model, `${name}: unchanged, not sent back`);
      assert.ok(read.lines.size > 0, name);
    }
  });

  it('draws a machine as fsm export does', () => {
    for (const name of ['MediaPlayer', 'Order']) {
      const file = join(root, 'test/unit/fixtures/geometry', name);
      const read = readMachine(readFileSync(`${file}.fsm`, 'utf8'), readFileSync(`${file}.fsm.layout`, 'utf8'));
      if ('problems' in read) throw new Error(JSON.stringify(read.problems));
      assert.equal(renderSvg(read.model), readFileSync(`${file}.svg`, 'utf8'), name);
    }
  });

  it('compares through keys that the merge finds again', () => {
    const read = readMachine(readFileSync(join(root, 'examples/MediaPlayer.fsm'), 'utf8'), undefined);
    if ('problems' in read) throw new Error('unreadable');
    const b = structuredClone(read.model);
    b.vertices.find((v) => v.name === 'Off')!.entry = 'sleep()';
    const [c] = compareModels(read.model, b);
    assert.equal(c.label, "state 'Off'");
    assert.deepEqual(c.described, ['entry: powerDown() → sleep()']);
    assert.equal(keysOf(b).get(c.key), c.newId);
  });

  it("gives what entering a submachine leads to at once, which validating its parent uses", () => {
    // Leaves leaves at once through its exit point; Again enters it again from there, forever.
    const leaves = '{ "version": 1, "name": "Leaves", "type": "behavioral", "points": [{ "name": "out", "type": "exitPoint" }], "initial": { "target": "Q" }, "elements": [{ "name": "Q", "type": "state", "transitions": [{ "type": "external", "target": "Leaves.out" }] }] }';
    const again = '{ "version": 1, "name": "Again", "type": "behavioral", "initial": { "target": "S" }, "elements": [{ "name": "S", "type": "state", "submachine": "Leaves.fsm", "points": [{ "name": "out", "type": "exitPoint", "transitions": [{ "type": "external", "target": "S" }] }] }] }';
    const loaded = load(leaves);
    assert.deepEqual(loaded.atOnce, { default: { finishes: false, exits: ['out'] }, points: {} });
    assert.deepEqual(atOnce(loaded.model), loaded.atOnce);
    const issues = validate(load(again).model, { 'Leaves.fsm': { found: true, name: loaded.name, points: loaded.points, atOnce: loaded.atOnce } });
    assert.deepEqual(issues.map((i) => i.message), ["Completion transitions form a cycle: 'S' -> 'S'. The machine would take them forever, without waiting for an event."]);
  });

  it('sees into the submachines of submachines, down to a cycle of them', async () => {
    // Wraps leaves at once only because Leaves does; Twice enters Wraps again from there, forever. Loop uses itself.
    const files: Record<string, string> = {
      'Leaves.fsm': '{ "version": 1, "name": "Leaves", "type": "behavioral", "points": [{ "name": "out", "type": "exitPoint" }], "initial": { "target": "Q" }, "elements": [{ "name": "Q", "type": "state", "transitions": [{ "type": "external", "target": "Leaves.out" }] }] }',
      'Wraps.fsm': '{ "version": 1, "name": "Wraps", "type": "behavioral", "points": [{ "name": "out", "type": "exitPoint" }], "initial": { "target": "W" }, "elements": [{ "name": "W", "type": "state", "submachine": "Leaves.fsm", "points": [{ "name": "out", "type": "exitPoint", "transitions": [{ "type": "external", "target": "Wraps.out" }] }] }] }',
      'Twice.fsm': '{ "version": 1, "name": "Twice", "type": "behavioral", "initial": { "target": "S" }, "elements": [{ "name": "S", "type": "state", "submachine": "Wraps.fsm", "points": [{ "name": "out", "type": "exitPoint", "transitions": [{ "type": "external", "target": "S" }] }] }] }',
      'Loop.fsm': '{ "version": 1, "name": "Loop", "type": "behavioral", "initial": { "target": "L" }, "elements": [{ "name": "L", "type": "state", "submachine": "Loop.fsm" }] }',
    };
    const find = async (_: string, path: string) => {
      if (!files[path]) return null;
      const l = load(files[path]);
      return { key: path, name: l.name, points: l.points, defaultEntry: l.defaultEntry, model: l.model };
    };
    const twice = load(files['Twice.fsm']).model;
    const info = await submachineSummaries('Twice.fsm', twice, find);
    assert.deepEqual(info['Wraps.fsm'].atOnce, { default: { finishes: false, exits: ['out'] }, points: {} });
    assert.deepEqual(validate(twice, info).map((i) => i.message), ["Completion transitions form a cycle: 'S' -> 'S'. The machine would take them forever, without waiting for an event."]);
    // Its own submachine: not seen into again, and reported.
    const loopModel = load(files['Loop.fsm']).model;
    const loop = await submachineSummaries('Loop.fsm', loopModel, find);
    assert.equal(loop['Loop.fsm'].found, true);
    assert.equal(loop['Loop.fsm'].atOnce, undefined);
    assert.equal(loop['Loop.fsm'].recursive, true);
    assert.deepEqual(validate(loopModel, loop).map((i) => i.message), ["Submachine state 'L' uses 'Loop.fsm', which uses this machine again (directly or through other machines): a machine can't contain itself."]);
    assert.equal(info['Wraps.fsm'].recursive, undefined);
  });
});
