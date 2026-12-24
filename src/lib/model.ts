// What Stitchgrain keeps: each pattern, which of its stitches are done, and a few settings.
import { DMC } from './dmc';
import { realDay } from './dates';
import { AppError } from './error-words';

export type Pattern = {
  id: string;
  name: string;
  /** The day it was made. */
  made: string;
  w: number;
  h: number;
  /** One letter a stitch, row by row: its place in `threads`, or '.' for bare fabric. */
  cells: string;
  /** DMC numbers. A thread's place here is also its symbol, so places never move. */
  threads: string[];
  /** Fabric count: stitches to the inch. */
  count: number;
};
export type Settings = {
  onboarded: boolean;
  /** How many of the two rating questions are used up (lib/rate.ts). Missing until 1.1.0 has first opened. */
  rateAsked?: 0 | 1 | 2;
};
export type Data = {
  patterns: Record<string, Pattern>;
  /** Stitched cells by pattern id, four to a hex digit. */
  done: Record<string, string>;
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = { onboarded: false };
export const blank = (): Data => ({ patterns: {}, done: {}, settings: { ...DEFAULT_SETTINGS } });

/** Patterns anyone can keep at once before buying. */
export const FREE_PATTERNS = 1;
export const MIN_SIDE = 10, MAX_WIDE = 250, MAX_HIGH = 400, MAX_THREADS = 50, MAX_NAME = 60;
export const COUNTS = [11, 14, 16, 18] as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const PLACE = new Map([...LETTERS].map((c, i) => [c, i]));
export const BARE = '.';
export const THREAD = new Map(DMC.map((t) => [t.code, t]));

export const pack = (cells: ArrayLike<number>) => Array.from(cells, (n) => (n < 0 ? BARE : LETTERS[n])).join('');
export const placeAt = (p: Pattern, i: number) => PLACE.get(p.cells[i]) ?? -1;

const digits = (cells: number) => Math.ceil(cells / 4);
export const noneDone = (p: Pattern) => '0'.repeat(digits(p.cells.length));
export const isDone = (done: string, i: number) => ((parseInt(done[i >> 2], 16) >> (i & 3)) & 1) === 1;

/** Marks stitches as done or not. Bare fabric has nothing to stitch, so it is never marked. */
export function mark(p: Pattern, done: string, at: number[], on: boolean): string {
  const d = [...done];
  for (const i of at) {
    if (!Number.isInteger(i) || i < 0 || i >= p.cells.length || p.cells[i] === BARE) continue;
    const v = parseInt(d[i >> 2], 16), bit = 1 << (i & 3);
    d[i >> 2] = (on ? v | bit : v & ~bit).toString(16);
  }
  return d.join('');
}

export type Tally = { place: number; code: string; total: number; done: number };
/** Every thread in use, most stitches first, with how many are done. */
export function tally(p: Pattern, done: string): Tally[] {
  const t = p.threads.map((code, place) => ({ place, code, total: 0, done: 0 }));
  for (let i = 0; i < p.cells.length; i++) {
    const n = placeAt(p, i);
    if (n < 0) continue;
    t[n].total++;
    if (isDone(done, i)) t[n].done++;
  }
  return t.filter((x) => x.total).sort((a, b) => b.total - a.total || a.place - b.place);
}

/**
 * Skeins to buy, rounded up. One stitch takes two diagonals on the front and about two sides on the back; an 8 m skein
 * splits into three lengths of two strands, and about a third goes on starts, ends and travelling.
 */
export function skeins(stitches: number, count: number): number {
  const each = ((2 * Math.SQRT2 + 2) * 25.4) / count;
  return stitches ? Math.ceil(stitches / Math.floor((24000 / each) * 0.65)) : 0;
}

/** Finished size in inches. */
export const size = (p: Pick<Pattern, 'w' | 'h' | 'count'>) => ({ wide: p.w / p.count, high: p.h / p.count });

/** Uses another thread in place of one. If the pattern already has it, the two become one; what is stitched stays stitched. */
export function swap(p: Pattern, place: number, code: string): Pattern {
  if (!p.threads[place] || !THREAD.has(code)) throw new AppError('That thread is not in the list.');
  const there = p.threads.indexOf(code);
  if (there === place) return p;
  if (there < 0) return { ...p, threads: p.threads.map((c, i) => (i === place ? code : c)) };
  // The old place stays in the list, unused, so no other thread's symbol changes.
  return { ...p, cells: p.cells.replaceAll(LETTERS[place], LETTERS[there]) };
}

const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
export const okId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{6,24}$/.test(v);
export const tidyName = (v: string) => Array.from(v.trim().replace(/\s+/g, ' ')).slice(0, MAX_NAME).join('').trim();

function okPattern(id: string, v: unknown): v is Pattern {
  if (!v || typeof v !== 'object') return false;
  const p = v as Pattern;
  return okId(id) && p.id === id && typeof p.name === 'string' && p.name !== '' && tidyName(p.name) === p.name && realDay(p.made)
    && whole(p.w, MIN_SIDE, MAX_WIDE) && whole(p.h, MIN_SIDE, MAX_HIGH) && (COUNTS as readonly number[]).includes(p.count)
    && Array.isArray(p.threads) && p.threads.length >= 1 && p.threads.length <= MAX_THREADS
    && p.threads.every((c) => THREAD.has(c)) && new Set(p.threads).size === p.threads.length
    && typeof p.cells === 'string' && p.cells.length === p.w * p.h
    && [...new Set(p.cells)].every((c) => c === BARE || (PLACE.get(c) ?? 99) < p.threads.length);
}
const okDone = (p: Pattern, v: unknown): v is string => typeof v === 'string' && v.length === digits(p.cells.length) && /^[0-9a-f]*$/.test(v);

type Raw = { patterns?: unknown; done?: unknown; settings?: unknown };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Keeps only what makes sense, and names the rest (a damaged file) so the app can say so and set it aside. */
export function checkData(raw: Raw): { data: Data; bad: { list: keyof Data; id: string }[] } {
  const data = blank();
  const bad: { list: keyof Data; id: string }[] = [];
  for (const [id, v] of Object.entries(obj(raw.patterns))) {
    if (okPattern(id, v)) data.patterns[id] = { id, name: v.name, made: v.made, w: v.w, h: v.h, cells: v.cells, threads: [...v.threads], count: v.count };
    else bad.push({ list: 'patterns', id });
  }
  for (const [id, v] of Object.entries(obj(raw.done))) {
    const p = Object.hasOwn(data.patterns, id) ? data.patterns[id] : undefined;
    if (p && okDone(p, v)) data.done[id] = mark(p, noneDone(p), [...p.cells].flatMap((_, i) => (isDone(v, i) ? [i] : [])), true);
    else bad.push({ list: 'done', id });
  }
  // A pattern whose progress is missing or damaged is still a pattern. The two are always saved together, so missing
  // progress is a loss and is said like a damaged one.
  for (const p of Object.values(data.patterns)) {
    if (!data.done[p.id] && !Object.hasOwn(obj(raw.done), p.id)) bad.push({ list: 'done', id: p.id });
    data.done[p.id] ??= noneDone(p);
  }
  const s = obj(raw.settings);
  for (const [id, v] of Object.entries(s)) {
    if (id === 'onboarded' && typeof v === 'boolean') data.settings.onboarded = v;
    else if (id === 'rateAsked' && (v === 0 || v === 1 || v === 2)) data.settings.rateAsked = v;
    else bad.push({ list: 'settings', id });
  }
  return { data, bad };
}
