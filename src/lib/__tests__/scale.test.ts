// The largest chart the app makes (160 by 320, 51,200 stitches), in time. The limits are for this PC, several times over
// what was measured: they catch work that grows out of hand, not a slow phone (42g, 41ze, 40k).
import { makeChart } from '../chart';
import { DMC } from '../dmc';
import { checkData, mark, noneDone, pack, type Pattern, tally } from '../model';
import { chartHtml } from '../pdf';

const W = 160, H = 320;
const timed = <T,>(what: string, limit: number, f: () => T): T => {
  const t = performance.now(), r = f(), ms = performance.now() - t;
  console.log(`${what}: ${ms.toFixed(0)} ms`);
  expect([what, ms < limit]).toEqual([what, true]);
  return r;
};

test('making, marking, counting, checking and printing the largest chart', () => {
  // Smooth colour with noise on it: more to tidy than a photo has.
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0, seed = 7; i < W * H; i++) for (let j = 0; j < 3; j++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    rgb[i * 3 + j] = Math.max(0, Math.min(255, 128 + 100 * Math.sin((i % W) / (17 + j * 9) + Math.floor(i / W) / (23 + j * 5)) + (seed % 41) - 20));
  }
  const c = timed('chart', 30_000, () => makeChart({ w: W, h: H, rgb }, DMC, { wide: W, most: 40 }));
  const p: Pattern = { id: 'pattern1', name: 'Big', made: '2026-12-20', w: c.w, h: c.h, count: 14, threads: c.threads.map((t) => DMC[t].code), cells: pack([...c.cells]) };
  expect(p.cells.length).toBe(W * H);
  let done = noneDone(p);
  timed('a hundred saves of a drawn line', 2500, () => { for (let k = 0; k < 100; k++) done = mark(p, done, Array.from({ length: 30 }, (_, i) => k * 400 + i), true); });
  expect(tally(p, done).reduce((n, t) => n + t.done, 0)).toBe(3000);
  timed('ten counts', 1500, () => { for (let k = 0; k < 10; k++) tally(p, done); });
  timed('reading twenty back', 6000, () => {
    const ids = Array.from({ length: 20 }, (_, i) => `pattern${i + 10}`);
    const r = checkData({ patterns: Object.fromEntries(ids.map((id) => [id, { ...p, id }])), done: Object.fromEntries(ids.map((id) => [id, done])), settings: {} });
    expect([Object.keys(r.data.patterns).length, r.bad]).toEqual([20, []]);
  });
  timed('the PDF page', 3000, () => chartHtml(p, 'x'));
}, 60_000);
