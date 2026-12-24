// The engine rewritten for speed (24 December 2026) against the one 1.0.1 shipped with: the same chart, stitch for stitch, for far
// less work. On an iPhone nothing compiles this code first, so each sine or square root costs as much as forty sums.
import { readFileSync } from 'fs';
import { join } from 'path';

import ref from './fixtures/charts.json';
import { makeChart as before } from './fixtures/chart-1.0.1';
import { makeChart, type Picture, toLab, wrong, wrongs } from '../chart';
import { DMC } from '../dmc';

const load = (r: (typeof ref)[number]): Picture => ({ w: r.w, h: r.h, rgb: new Uint8Array(readFileSync(join(__dirname, 'fixtures', `${r.name}.bin`))) });
function random(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
const whole = (c: ReturnType<typeof makeChart>) => ({ ...c, cells: Array.from(c.cells) });

test.each(ref)('$name: the same chart as 1.0.1, with and without its background', (r) => {
  const p = load(r), round = new Uint8Array(r.w * r.h).map((_, i) => ((i % r.w) - r.w / 2) ** 2 + (Math.floor(i / r.w) - r.h / 2) ** 2 < 900 ? 1 : 0);
  for (const o of [{ wide: r.w, most: 20 }, { wide: r.w, most: 40, mask: round }]) expect(whole(makeChart(p, DMC, o))).toEqual(whole(before(p, DMC, o)));
});

test('the same charts as 1.0.1 from thirty made-up pictures, one stitch wide upwards', () => {
  const rnd = random(5);
  for (let n = 0; n < 30; n++) {
    const wide = 1 + Math.floor(rnd() * 45), h = 1 + Math.floor(rnd() * 45), k = 1 + Math.floor(rnd() * 2), W = wide * k, H = h * k;
    const base = [rnd() * 255, rnd() * 255, rnd() * 255], noise = rnd() * 80, step = 1 + Math.floor(rnd() * 9), most = 1 + Math.floor(rnd() * 40);
    const rgb = Uint8ClampedArray.from({ length: W * H * 3 }, (_, i) => {
      const j = i % 3, x = Math.floor(i / 3) % W, y = Math.floor(i / 3 / W);
      return (n % 3 === 0 ? base[j] + 70 * Math.sin(x / step) + 50 * Math.cos(y / 7) : n % 3 === 1 ? ((Math.floor(x / step) + Math.floor(y / step) * (j + 1)) % 5) * 60 : base[j]) + (rnd() - 0.5) * noise;
    });
    const mask = n % 4 ? undefined : new Uint8Array(wide * h).map((_, i) => (i % wide < wide / 2 ? 1 : 0));
    expect([n, whole(makeChart({ w: W, h: H, rgb }, DMC, { wide, most, mask }))]).toEqual([n, whole(before({ w: W, h: H, rgb }, DMC, { wide, most, mask }))]);
  }
});

test('the quick colour comparison gives the same answers as the plain one, greys and opposite hues included', () => {
  const rnd = random(9), lab = toLab(DMC.flatMap((t) => [1, 3, 5].map((i) => parseInt(t.hex.slice(i, i + 2), 16))));
  const list = [...Array.from({ length: DMC.length }, (_, i) => [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]), [50, 0, 0], [50, 20, 0], [50, -20, 0], [50, 0, -30], [50, 0, 30], [0, 0, 0], [100, 0, 0]];
  const T = new Float64Array(list.flatMap(([L, a, b]) => [L, a, b, Math.sqrt(a * a + b * b)])), out = new Float32Array(list.length + 1);
  let worst = 0;
  for (const [L, a, b] of [...list.slice(-7), ...Array.from({ length: 400 }, () => [rnd() * 100, rnd() * 200 - 100, rnd() * 200 - 100])]) {
    wrongs(L, a, b, T, out, 1);
    list.forEach((t, i) => { worst = Math.max(worst, Math.abs(Math.sqrt(out[i + 1]) - wrong(L, a, b, t[0], t[1], t[2]))); });
  }
  expect(worst).toBeLessThan(0.0001);
});

test('a third of the slow sums, or fewer', () => {
  const all = load(ref[0]), p = { w: 60, h: 40, rgb: all.rgb.filter((_, i) => Math.floor(i / 3) % all.w < 60 && i / 3 < all.w * 40) }, slow = ['sin', 'cos', 'atan2', 'exp', 'sqrt', 'abs', 'min', 'max', 'round'] as const;
  const M = Math as unknown as Record<string, (...a: number[]) => number>;
  const count = (make: typeof makeChart) => {
    let n = 0;
    const real = slow.map((f) => M[f]);
    slow.forEach((f, i) => { M[f] = (...a) => { n++; return real[i](...a); }; });
    try { make(p, DMC, { wide: p.w, most: 20 }); } finally { slow.forEach((f, i) => { M[f] = real[i]; }); }
    return n;
  };
  const was = count(before), now = count(makeChart);
  console.log(`slow sums: ${was} in 1.0.1, ${now} now`);
  expect(now).toBeLessThan(was / 3);
});
