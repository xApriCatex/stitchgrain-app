// The phone's own storage on a real SQLite: saved, read back, a damaged row set aside once, a failed restore undone.
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy of the module per launch */
import { mark, noneDone, type Pattern } from '../model';
let mockDb = new (require('node:sqlite').DatabaseSync)(':memory:');
const mockFail = { on: '' };
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: () => ({
    getFirstSync: (q: string, ...a: string[]) => mockDb.prepare(q).get(...a),
    getAllSync: (q: string) => mockDb.prepare(q).all(),
    execSync: (q: string) => mockDb.exec(q),
    runSync: (q: string, ...a: string[]) => { if (mockFail.on && a.includes(mockFail.on)) throw new Error('disk full'); return mockDb.prepare(q).run(...a); },
    withTransactionSync: (f: () => void) => { mockDb.exec('BEGIN'); try { f(); mockDb.exec('COMMIT'); } catch (e) { mockDb.exec('ROLLBACK'); throw e; } },
  }),
}));
jest.mock('../paths.native', () => ({ support: () => ({ exists: true, create() {} }), dirUri: () => 'x' }));

type Db = typeof import('../db.native');
const launch = (): Db => { let m!: Db; jest.isolateModules(() => { m = require('../db.native'); }); return m; };

const make = (id: string): Pattern => ({ id, name: 'Cat', made: '2026-12-20', w: 10, h: 10, count: 14, threads: ['310'], cells: 'A'.repeat(100) });
const none = noneDone(make('pattern1'));
const save = (db: Db, id: string) => db.batch(() => { db.put('pattern', id, make(id)); db.put('done', id, none); });

test('saved rows come back; a damaged pattern is reported once with its progress, then set aside', () => {
  const a = launch();
  expect(a.loadAll().patterns).toEqual({});
  save(a, 'pattern1'); save(a, 'pattern2');
  mockDb.exec("UPDATE item SET json = '{torn' WHERE kind = 'pattern' AND id = 'pattern2'");
  const b = launch();
  expect(b.loadAll()).toEqual({ patterns: { pattern1: make('pattern1') }, done: { pattern1: none }, settings: { onboarded: false } });
  expect(b.loadProblem()).toBe(2);
  const c = launch();
  c.loadAll();
  expect(c.loadProblem()).toBe(0);
  expect(c.setAside()).toBe(2); // a backup still says so
});

test('damaged progress never costs the pattern: it opens with nothing marked', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  mockDb.exec("UPDATE item SET json = '\"zz\"' WHERE kind = 'done'");
  const b = launch();
  expect(b.loadAll().done).toEqual({ pattern1: none });
  expect(b.loadProblem()).toBe(1);
  b.put('done', 'pattern1', mark(make('pattern1'), none, [0], true));
  expect(b.setAside()).toBe(0);
});

test('damaged rows that could not be set aside still count as left out of a backup', () => {
  mockDb.exec("DELETE FROM item; INSERT INTO item VALUES ('pattern', 'pattern5', '{torn'), ('mystery', 'x', '1')");
  mockFail.on = 'bad:pattern';
  const a = launch();
  expect(a.loadAll().patterns).toEqual({});
  mockFail.on = '';
  expect(a.setAside()).toBe(2);
});

test('deleting a pattern leaves nothing of it; a delete or restore that fails halfway changes nothing', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  const before = launch().loadAll();
  mockFail.on = 'pattern3';
  const next = { patterns: { pattern3: make('pattern3') }, done: { pattern3: none }, settings: { onboarded: true } };
  expect(() => a.replaceAll(next)).toThrow();
  expect(() => a.batch(() => { a.remove('pattern', 'pattern1'); a.put('done', 'pattern3', none); })).toThrow();
  mockFail.on = '';
  expect(launch().loadAll()).toEqual(before);
  a.replaceAll(next); a.replaceAll(next);
  expect(launch().loadAll()).toEqual(next);
  a.batch(() => { a.remove('pattern', 'pattern3'); a.remove('done', 'pattern3'); });
  expect(mockDb.prepare("SELECT count(*) AS n FROM item WHERE id = 'pattern3'").get().n).toBe(0);
  expect(mockDb.prepare('PRAGMA secure_delete').get().secure_delete).toBe(1);
});

test('43eg: a second damaged copy never replaces the first, and both go when the pattern is deleted', () => {
  mockDb.exec('DELETE FROM item');
  for (const torn of ['{first', '{second']) {
    const a = launch(); a.loadAll(); save(a, 'pattern1');
    mockDb.exec(`UPDATE item SET json = '${torn}' WHERE kind = 'pattern'`);
    launch().loadAll();
  }
  const kept = mockDb.prepare("SELECT json FROM item WHERE kind = 'bad:pattern' ORDER BY json").all().map((r: { json: string }) => r.json);
  expect(kept).toEqual(['{first', '{second']);
  mockDb.exec("INSERT INTO item VALUES ('pattern', 'pattern1', '{third')");
  mockFail.on = 'bad:pattern'; // the newest one could not even be set aside
  const b = launch(); b.loadAll();
  mockFail.on = '';
  expect(b.setAside()).toBe(2); // one pattern and its progress, however many copies
  b.remove('pattern', 'pattern1'); b.remove('done', 'pattern1');
  expect(mockDb.prepare('SELECT count(*) AS n FROM item').get().n).toBe(0);
});

test('41g: progress that is missing altogether is said once, and the pattern still opens', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  mockDb.exec("DELETE FROM item WHERE kind = 'done'");
  const b = launch();
  expect(b.loadAll().done).toEqual({ pattern1: none });
  expect(b.loadProblem()).toBe(1);
  const c = launch(); c.loadAll();
  expect(c.loadProblem()).toBe(0);
  expect(c.setAside()).toBe(1); // 43hs: the empty replacement is still missing the saved marks
});

test('43hs: missing marks count once even when the phone cannot save a replacement', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  mockDb.exec("DELETE FROM item WHERE kind = 'done'");
  const b = launch();
  mockFail.on = 'pattern1';
  try { expect(b.loadAll().done).toEqual({ pattern1: none }); } finally { mockFail.on = ''; }
  expect(b.setAside()).toBe(1);
  b.put('done', 'pattern1', mark(make('pattern1'), none, [0], true));
  expect(b.setAside()).toBe(0);
});

test('42p/43x: what was deleted cannot be read out of the file', () => {
  const { mkdtempSync, readdirSync, readFileSync, rmSync } = require('fs');
  const { join } = require('path');
  const dir = mkdtempSync(join(require('os').tmpdir(), 'stitchgrain-'));
  const memory = mockDb;
  const d = new (require('node:sqlite').DatabaseSync)(join(dir, 'x.db'));
  mockDb = d;
  try {
    const a = launch(); a.loadAll();
    const secret = { ...make('pattern1'), name: 'Grandma Edith', cells: 'QZ'.repeat(50) };
    a.batch(() => { a.put('pattern', 'pattern1', secret); a.put('done', 'pattern1', none); });
    const raw = () => readdirSync(dir).map((f: string) => readFileSync(join(dir, f), 'latin1')).join('');
    expect(raw()).toContain('Grandma Edith');
    a.batch(() => { a.remove('pattern', 'pattern1'); a.remove('done', 'pattern1'); });
    expect(raw()).not.toMatch(/Grandma Edith|QZQZ/);
  } finally { mockDb = memory; d.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('damaged progress is set aside as it was found, counted once, and never replaced by the empty one', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  mockDb.exec("UPDATE item SET json = '{torn marks' WHERE kind = 'done'");
  const b = launch();
  expect(b.loadAll().done).toEqual({ pattern1: none });
  expect(b.loadProblem()).toBe(1);
  expect(mockDb.prepare("SELECT json FROM item WHERE kind = 'bad:done'").all().map((r: { json: string }) => r.json)).toEqual(['{torn marks']);
});

test('damaged marks stay counted as left out of a backup at every later start, until a stitch is marked again', () => {
  mockDb.exec('DELETE FROM item');
  const a = launch(); a.loadAll(); save(a, 'pattern1');
  mockDb.exec("UPDATE item SET json = '{torn marks' WHERE kind = 'done'");
  launch().loadAll();
  for (let i = 0; i < 2; i++) {
    const b = launch(); b.loadAll();
    expect(b.loadProblem()).toBe(0); // said at the start that found it
    expect(b.setAside()).toBe(1);
  }
  const c = launch(); c.loadAll();
  c.put('done', 'pattern1', mark(make('pattern1'), none, [0], true));
  expect(c.setAside()).toBe(0);
});
