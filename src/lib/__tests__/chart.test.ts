// Holds the app's chart engine to the script the blind judge saw (tools/chart-fixtures.py writes the pictures and numbers).
import { readFileSync } from 'fs';
import { join } from 'path';

import ref from './fixtures/charts.json';
import { apart, makeChart, patches, shrink, toLab, type Picture } from '../chart';
import { DMC } from '../dmc';

const load = (name: string, w: number, h: number): Picture => ({ w, h, rgb: new Uint8Array(readFileSync(join(__dirname, 'fixtures', `${name}.bin`))) });

function measure(p: Picture, most = 30, mask?: Uint8Array) {
  const c = makeChart(p, DMC, { wide: p.w, most, mask });
  const lab = toLab(p.rgb), T = toLab(c.threads.flatMap((t) => [1, 3, 5].map((i) => parseInt(DMC[t].hex.slice(i, i + 2), 16))));
  const off: number[] = [];
  c.cells.forEach((n, i) => { if (n >= 0) off.push(apart(lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2], T[n * 3], T[n * 3 + 1], T[n * 3 + 2])); });
  off.sort((a, b) => a - b);
  return { c, mid: off[off.length >> 1], worst: off[Math.floor(off.length * 0.9)], lone: patches(c.cells, c.w, c.h).filter((q) => q.length === 1).length / off.length };
}

test('colour difference matches the published check pairs (Sharma 2005)', () => {
  expect(apart(50, 2.6772, -79.7751, 50, 0, -82.7485)).toBeCloseTo(2.0425, 3);
  expect(apart(50, -1.1848, -84.8006, 50, 0, -82.7485)).toBeCloseTo(1, 3);
  expect(apart(50, 2.5, 0, 73, 25, -18)).toBeCloseTo(27.1492, 3);
  expect(apart(50, 2.5, 0, 58, 24, 15)).toBeCloseTo(19.4535, 3);
  expect(apart(2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514)).toBeCloseTo(0.9082, 3);
  expect(apart(22.7233, 20.0904, -46.694, 23.0331, 14.973, -42.5619)).toBeCloseTo(2.0373, 3);
});

test.each(ref)('$name is as close to the photo and as clean as the judged chart', (r) => {
  const m = measure(load(r.name, r.w, r.h));
  console.log(`${r.name}: off ${m.mid.toFixed(2)} (script ${r.mid}), worst tenth ${m.worst.toFixed(2)} (${r.worst}), lone ${(m.lone * 100).toFixed(1)}% (${(r.lone * 100).toFixed(1)}%), threads ${m.c.threads.length} (${r.colours})`);
  expect(m.mid).toBeLessThan(r.mid * 1.08);
  expect(m.worst).toBeLessThan(r.worst * 1.1);
  expect(m.lone).toBeLessThan(r.lone + 0.01);
  expect(m.c.threads.length).toBeLessThanOrEqual(30);
  expect(m.c.light).toBeCloseTo(r.light, 0);
  expect(Math.abs(m.c.busy - r.busy)).toBeLessThan(0.03);
});

test('counts add up, every thread is used, and the same photo gives the same chart', () => {
  const p = load(ref[0].name, ref[0].w, ref[0].h), a = measure(p, 12).c, b = measure(p, 12).c;
  expect(a.threads.length).toBeLessThanOrEqual(12);
  expect(new Set(a.threads).size).toBe(a.threads.length);
  expect(a.counts.reduce((x, y) => x + y)).toBe(p.w * p.h);
  a.counts.forEach((n, i) => expect(a.cells.filter((c) => c === i).length).toBe(n));
  expect(Array.from(b.cells)).toEqual(Array.from(a.cells));
});

test('a cut-out leaves the rest as bare fabric', () => {
  const p = load(ref[0].name, ref[0].w, ref[0].h), mask = new Uint8Array(p.w * p.h).map((_, i) => (i % p.w < 50 ? 1 : 0));
  const c = measure(p, 10, mask).c;
  c.cells.forEach((n, i) => expect(n >= 0).toBe(mask[i] === 1));
  expect(makeChart(p, DMC, { wide: p.w, most: 10, mask: new Uint8Array(p.w * p.h) }).threads).toEqual([]);
});

test('one flat colour, tiny and thin pictures all give a chart', () => {
  const flat = (w: number, h: number) => ({ w, h, rgb: new Uint8Array(w * h * 3).fill(200) });
  for (const [w, h] of [[60, 40], [1, 1], [300, 2], [2, 300]]) {
    const c = makeChart(flat(w, h), DMC, { wide: Math.min(w, 40), most: 20 });
    expect(c.threads).toHaveLength(1);
    expect(c.cells.length).toBe(c.w * c.h);
  }
});

test('shrinking keeps the average colour', () => {
  const p = load(ref[0].name, ref[0].w, ref[0].h), s = shrink(p, 37, 41);
  const mean = (q: Picture) => Array.from(q.rgb).reduce((a, b) => a + b, 0) / q.rgb.length;
  expect(Math.abs(mean(s) - mean(p))).toBeLessThan(0.6);
});
