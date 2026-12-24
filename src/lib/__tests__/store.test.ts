// Patterns, progress, thread swaps, the free limit and backup, through the app's own store (browser storage stand-in).
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy of the store per launch */
import { makeBackup, readBackup } from '../backup';
import { blank, checkData, isDone, mark, noneDone, type Pattern, skeins, swap, tally, tidyName } from '../model';

const mockPro = { on: false };
jest.mock('../pro', () => ({ isPro: () => mockPro.on, NEEDS_PRO: jest.requireActual('../pro-common').NEEDS_PRO }));

// The phone's storage has its own test (db-native); here the browser stand-in carries the store.
jest.mock('../db', () => jest.requireActual('../db.ts'));

const make = (id: string, over: Partial<Pattern> = {}): Pattern => ({ id, name: 'Biscuit the cat', made: '2026-12-20', w: 10, h: 10, count: 14,
  threads: ['310', '321', '3865'], cells: 'A'.repeat(50) + 'B'.repeat(30) + 'C'.repeat(10) + '.'.repeat(10), ...over });

function fresh() {
  jest.resetModules();
  return { store: require('../store') as typeof import('../store'), db: require('../db') as typeof import('../db') };
}
const box = new Map<string, string>();
let full = false;
beforeEach(() => {
  box.clear(); full = false; mockPro.on = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => box.get(k) ?? null, removeItem: (k: string) => { box.delete(k); },
    setItem: (k: string, v: string) => { if (full) throw new Error('full'); box.set(k, v); } } });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

test('a pattern, its marks and its swaps come back after a restart', () => {
  const a = fresh().store;
  a.addPattern(make('pattern1'));
  a.markStitches('pattern1', [0, 1, 55, 95, 999, -1, 2.5], true);
  a.markStitches('pattern1', [1], false);
  a.swapThread('pattern1', 1, '666');
  a.rename('pattern1', '  Biscuit   again ');
  const d = fresh().store.getData();
  expect(d.patterns.pattern1.threads).toEqual(['310', '666', '3865']);
  expect(d.patterns.pattern1.name).toBe('Biscuit again');
  expect(Array.from({ length: 100 }, (_, i) => i).filter((i) => isDone(d.done.pattern1, i))).toEqual([0, 55]);
  expect(tally(d.patterns.pattern1, d.done.pattern1).map((t) => [t.code, t.total, t.done])).toEqual([['310', 50, 1], ['666', 30, 1], ['3865', 10, 0]]);
});

test('one pattern is free; deleting makes room; Pro keeps more', () => {
  const { store } = fresh();
  store.addPattern(make('pattern1'));
  store.addPattern(make('pattern1')); // a double tap is one pattern
  expect(() => store.addPattern(make('pattern2'))).toThrow(/one pattern for free/);
  store.removePattern('pattern1');
  expect(() => store.markStitches('pattern1', [0], true)).toThrow(/no longer/);
  store.addPattern(make('pattern2'));
  mockPro.on = true;
  store.addPattern(make('pattern3', { made: '2026-12-21' }));
  expect(store.listed(store.getData()).map((p) => p.id)).toEqual(['pattern3', 'pattern2']);
});

test('a full phone changes nothing on screen or on disk, and says so', () => {
  const { store } = fresh();
  store.addPattern(make('pattern1'));
  const before = JSON.parse(JSON.stringify(store.getData()));
  full = true;
  expect(() => store.markStitches('pattern1', [0], true)).toThrow(/no room left/);
  expect(() => store.removePattern('pattern1')).toThrow(/no room left/);
  expect(() => store.swapThread('pattern1', 0, '666')).toThrow(/no room left/);
  expect(store.getData()).toEqual(before);
  full = false;
  expect(fresh().store.getData()).toEqual(before);
});

test('swapping to a thread already there joins the two and keeps the stitched marks and the other symbols', () => {
  const p = make('pattern1'), done = mark(p, noneDone(p), [0, 60], true), q = swap(p, 0, '321');
  expect(q.threads).toEqual(p.threads);
  expect(tally(q, done)).toEqual([{ place: 1, code: '321', total: 80, done: 2 }, { place: 2, code: '3865', total: 10, done: 0 }]);
  expect(checkData({ patterns: { pattern1: q }, done: { pattern1: done }, settings: {} }).bad).toEqual([]);
  expect(() => swap(p, 0, 'nope')).toThrow();
  expect(() => swap(p, 9, '310')).toThrow();
  expect(swap(p, 0, '310')).toBe(p);
});

test('a backup round trip keeps every field; anything odd in it is refused whole', () => {
  const p = make('pattern1'), d = { ...blank(), patterns: { pattern1: p }, done: { pattern1: mark(p, noneDone(p), [3, 4], true) } };
  expect(readBackup(makeBackup(d))).toEqual({ next: { ...d, settings: { onboarded: true } }, patterns: 1 });
  const bend = (f: (b: ReturnType<typeof JSON.parse>) => void) => { const b = JSON.parse(makeBackup(d)); f(b); return () => readBackup(JSON.stringify(b)); };
  expect(bend((b) => { b.patterns.pattern1.cells = 'A'; })).toThrow(/damaged/);
  expect(bend((b) => { b.patterns.pattern1.cells = 'Z'.repeat(100); })).toThrow(/damaged/);
  expect(bend((b) => { b.patterns.pattern1.threads = ['310', '310', '321']; })).toThrow(/damaged/);
  expect(bend((b) => { b.patterns.pattern1.made = '2026-02-30'; })).toThrow(/damaged/);
  expect(bend((b) => { b.patterns.pattern1.count = 0; })).toThrow(/damaged/);
  expect(bend((b) => { b.done.pattern1 = 'zz'; })).toThrow(/damaged/);
  expect(bend((b) => { delete b.done.pattern1; })).toThrow(/damaged/);
  expect(bend((b) => { b.done.ghost99 = '0'; })).toThrow(/damaged/);
  expect(bend((b) => { b.version = 2; })).toThrow(/newer/);
  expect(bend((b) => { b.kind = 'petalday-year'; })).toThrow(/isn't a Stitchgrain backup/);
  expect(() => readBackup('{')).toThrow(/isn't a Stitchgrain backup/);
  expect(() => readBackup('null')).toThrow(/isn't a Stitchgrain backup/);
});

test('one damaged pattern is set aside and counted; the rest still open', () => {
  const a = fresh();
  mockPro.on = true;
  a.store.addPattern(make('pattern1'));
  a.store.addPattern(make('pattern2'));
  const saved = JSON.parse(box.get('stitchgrain.v1')!);
  saved.patterns.pattern1.w = 'ten';
  box.set('stitchgrain.v1', JSON.stringify(saved));
  const b = fresh();
  expect(Object.keys(b.store.getData().patterns)).toEqual(['pattern2']);
  expect(b.db.loadProblem()).toBe(2); // the pattern and its progress
  expect(b.store.leftOut()).toBe(2);
});

test('43hs: no backup of an empty stand-in when every pattern was unreadable', () => {
  box.set('stitchgrain.v1', JSON.stringify({ ...blank(), patterns: { pattern1: {} } }));
  expect(() => fresh().store.leftOut()).toThrow(/no patterns/i);
});

test('names and skeins', () => {
  expect(tidyName(`  a\n\tb  ${'x'.repeat(80)}`)).toHaveLength(60);
  expect(tidyName('   ')).toBe('');
  expect(skeins(0, 14)).toBe(0);
  expect(skeins(1, 14)).toBe(1);
  // 24 m of doubled thread, 8.76 mm a stitch on 14 count, a third lost: about 1,780 stitches to a skein.
  expect(skeins(1780, 14)).toBe(1);
  expect(skeins(1781, 14)).toBe(2);
  expect(skeins(5000, 11)).toBeGreaterThan(skeins(5000, 18));
});

test('43ch: patterns read again by "Try again" do not cost the next change', () => {
  fresh().store.addPattern(make('pattern1'));
  const good = [...box];
  const realGet = localStorage.getItem;
  localStorage.getItem = () => { throw new Error('storage asleep'); };
  const { store } = fresh();
  expect(store.unreadable()).toBe(true);
  expect(() => store.setSetting('onboarded', true)).toThrow(store.READ_FAILED);
  localStorage.getItem = realGet;
  expect(store.retryRead()).toBe(true);
  expect(store.unreadable()).toBe(false);
  store.rename('pattern1', 'Back again'); // not refused
  expect(store.getData().patterns.pattern1.name).toBe('Back again');
  expect(good.length).toBeGreaterThan(0);
});

test('43ch: a change made on the empty stand-in is refused once, when the patterns come back with it', () => {
  fresh().store.addPattern(make('pattern1'));
  const realGet = localStorage.getItem;
  localStorage.getItem = () => { throw new Error('storage asleep'); };
  const { store } = fresh();
  localStorage.getItem = realGet;
  expect(() => store.setSetting('onboarded', true)).toThrow(store.READ_BACK);
  store.setSetting('onboarded', true);
  expect(store.getData().settings.onboarded).toBe(true);
  expect(Object.keys(store.getData().patterns)).toEqual(['pattern1']);
});

test('a restore keeps this phone\'s own note of the ratings it has asked for, and brings none from the file', () => {
  const { store } = fresh();
  store.addPattern(make('pattern1'));
  store.setSetting('rateAsked', 1);
  store.replaceAll({ patterns: {}, done: {}, settings: { onboarded: true, rateAsked: 2 } });
  expect(store.getData().settings).toEqual({ onboarded: true, rateAsked: 1 });
  expect(fresh().store.getData().settings).toEqual({ onboarded: true, rateAsked: 1 });
});
