// Checklist audit of 20 December 2026: what is frozen once 1.0 is out, and source scans that keep a fixed fault fixed.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

import { DMC } from '../dmc';
import { SHAPES } from '../symbols';

const SRC = join(__dirname, '..', '..');
const ROOT = join(SRC, '..');
test('43hs: empty pattern names explain the default or ask for a name', () => {
  expect(readFileSync(join(SRC, 'app/new.tsx'), 'utf8')).toContain('placeholder="Leave blank for My pattern"');
  expect(readFileSync(join(SRC, 'app/threads/[id].tsx'), 'utf8')).toContain('placeholder="Give the pattern a name"');
});
const files = (dir: string): string[] => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return n === '__tests__' ? [] : files(p);
  return /\.tsx?$/.test(n) ? [p] : [];
});
const all = files(SRC);
const text = (f: string) => readFileSync(f, 'utf8');
const short = (f: string) => relative(SRC, f).split('\\').join('/');
const mark = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

describe('43hf: what saved patterns and printed charts rely on never changes', () => {
  // A chart already printed shows these symbols in this order: a new one is only ever added at the end, as a new app
  // version's decision, with this mark changed on purpose.
  test('the chart symbols and their order', () => {
    expect([SHAPES.length, mark(JSON.stringify(SHAPES))]).toEqual([25, 'ecad2562230a0b9b']);
  });
  // A saved pattern names its threads by code: one taken out of the list would make that pattern unreadable.
  test('the thread codes', () => {
    const codes = DMC.map(t => t.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect([codes.length, mark([...codes].sort().join(' '))]).toEqual([487, '3380f81bd949f339']);
  });
});

test('42u: no invisible characters in the app, its robot flows or its store text', () => {
  const hidden = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb]/;
  expect(hidden.test('a\u200bb')).toBe(true);
  const flows = join(ROOT, 'e2e/flows');
  expect([...all, ...readdirSync(flows).map(f => join(flows, f))].filter(f => hidden.test(text(f)))).toEqual([]);
});

test('29: a page being drawn never asks the store directly, which React may remember and never ask again', () => {
  for (const f of all.filter(x => /^(app|components)\//.test(short(x)))) expect([short(f), /\{unreadable\(\)|if \(unreadable\(\)\) return <|\bera\(\)/.test(text(f))]).toEqual([short(f), false]);
});

test('43di: only the store touches the database', () => {
  const users = all.filter(f => /from '(@\/lib|\.)\/db(\.native)?'/.test(text(f))).map(short);
  expect(users).toEqual(['lib/store.ts']);
});

describe("43cf: every write a screen makes goes through the couldn't-save wrapper (attempt) or a try", () => {
  const WRITES = ['addPattern', 'rename', 'setCount', 'swapThread', 'markStitches', 'removePattern', 'setSetting', 'replaceAll'];
  /** Whether the text at `at` sits inside `attempt(...)` or a `try { }` block, walking outwards through the brackets. */
  const guarded = (src: string, at: number) => {
    let paren = 0, brace = 0;
    for (let i = at - 1; i >= 0; i--) {
      const ch = src[i];
      if (ch === ')') paren++;
      else if (ch === '}') brace++;
      else if (ch === '(') { if (paren) paren--; else if (/attempt\s*$/.test(src.slice(Math.max(0, i - 12), i))) return true; }
      else if (ch === '{') { if (brace) brace--; else if (/try\s*$/.test(src.slice(Math.max(0, i - 8), i))) return true; }
    }
    return false;
  };
  const unguarded = (src: string) => [...src.matchAll(new RegExp(`\\b(${WRITES.join('|')})\\(`, 'g'))]
    .filter(m => !guarded(src, m.index)).map(m => src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index)).trim());

  test('the detector itself: finds a bare write, passes one inside attempt or try', () => {
    expect(unguarded('const go = () => { rename(x); };\n')).toHaveLength(1);
    expect(unguarded('const go = () => attempt(() => { rename(x); });\n')).toEqual([]);
    expect(unguarded('function f() { try { a(); } catch {} setSetting("a", 1); }\n')).toHaveLength(1);
  });
  test('no screen or component writes without it', () => {
    const screens = all.filter(f => /^(app|components)\//.test(short(f)));
    expect(screens.length).toBeGreaterThan(10);
    expect(screens.flatMap(f => unguarded(text(f)).map(l => `${short(f)}: ${l}`))).toEqual([]);
  });
});

test('43fp: the shared page moves out of the way of the keyboard', () => {
  const typing = all.filter(f => short(f) === 'components/ui.tsx' || /<(TextInput|Field)\b/.test(text(f)));
  for (const f of typing) for (const m of text(f).matchAll(/<ScrollView\b[^>]*>/g)) {
    if (!/\bhorizontal\b/.test(m[0])) expect([short(f), m[0]]).toEqual([short(f), expect.stringMatching(/\sautomaticallyAdjustKeyboardInsets(?=[\s>])/)]);
  }
});

test("43cm/43ee: no wait or tap guard is timed by the phone's own clock, which can be set back", () => {
  const timed = all.filter(f => /Date\.now\(\)\s*-|-\s*Date\.now\(\)|at:\s*Date\.now\(\)/.test(text(f))).map(short);
  expect(timed).toEqual([]);
});

test('43hh: each picture in the app is the size it is meant to be', () => {
  const size = (f: string) => { const b = readFileSync(join(ROOT, 'assets/images', f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  expect(size('icon.png')).toEqual([1024, 1024]);
  for (const f of ['splash-icon.png', 'android-icon-foreground.png', 'favicon.png']) { const [w, h] = size(f); expect([f, w]).toEqual([f, h]); }
});
