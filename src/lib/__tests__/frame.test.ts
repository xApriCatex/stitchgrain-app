// Where the frame starts once the phone has found the subject (lib/frame.ts), on stand-in masks: the phone's own cut-out runs only
// on a real iPhone.
import { boxOf, closeUp } from '../frame';

const W = 96, H = 128;
/** A mask with everything set for which `on` says so. */
const mask = (on: (x: number, y: number) => boolean) => Uint8Array.from({ length: W * H }, (_, i) => (on(i % W, Math.floor(i / W)) ? 1 : 0));
const round = (x: number, y: number, r: number) => (px: number, py: number) => (px - x) ** 2 + (py - y) ** 2 < r * r;
/** The part of a photo, in shares of it, that a frame shows (as new.tsx works it out). */
function shown(z: { zoom: number; x: number; y: number }, iw: number, ih: number, k: number) {
  const w = Math.min(iw, ih * k) / z.zoom, h = w / k, mid = (v: number, part: number, all: number) => Math.max(0, Math.min(all - part, v * all - part / 2));
  const x = mid(z.x, w, iw), y = mid(z.y, h, ih);
  return { x0: x / iw, x1: (x + w) / iw, y0: y / ih, y1: (y + h) / ih };
}

test('a small pet in a big photo: the whole of it is in the frame, about three times as large', () => {
  const b = boxOf(mask(round(30, 80, 12)), W, H)!, z = closeUp(b, 1200, 1600, 0.75)!;
  const s = shown(z, 1200, 1600, 0.75);
  expect(z.zoom).toBeGreaterThan(2.5);
  expect(s.x0).toBeLessThan(18.5 / W); expect(s.x1).toBeGreaterThan(41.5 / W);
  expect(s.y0).toBeLessThan(68.5 / H); expect(s.y1).toBeGreaterThan(91.5 / H);
});

test('a subject at the edge of the photo, tall, wide or in a square photo, is never cut', () => {
  for (const [iw, ih, k] of [[1200, 1600, 0.75], [1600, 900, 16 / 9], [1000, 1000, 1], [3000, 1000, 2], [500, 1600, 0.5]]) {
    for (const on of [round(4, 60, 20), round(80, 110, 25), (x: number, y: number) => x > 40 && x < 50 && y > 10 && y < 90, (x: number, y: number) => y > 60 && y < 70 && x > 5 && x < 60]) {
      const b = boxOf(mask(on), W, H)!, z = closeUp(b, iw, ih, k);
      if (!z) continue;
      const s = shown(z, iw, ih, k);
      expect(z.zoom).toBeLessThanOrEqual(3);
      for (const [lo, hi, a, c] of [[s.x0, s.x1, b.x0, b.x1], [s.y0, s.y1, b.y0, b.y1]]) { expect(lo).toBeLessThanOrEqual(a + 1e-9); expect(hi).toBeGreaterThanOrEqual(c - 1e-9); }
    }
  }
});

test('left alone: a subject that fills the photo already, one hardly there, none at all', () => {
  expect(closeUp(boxOf(mask((x, y) => x > 10 && x < 86 && y > 15), W, H), 1200, 1600, 0.75)).toBeNull();
  expect(boxOf(mask((x, y) => x < 5 && y < 5), W, H)).toBeNull();
  expect(closeUp(boxOf(mask(() => false), W, H), 1200, 1600, 0.75)).toBeNull();
});

test('a few stray specks far from the subject do not pull the frame open', () => {
  const pet = round(48, 64, 14);
  const clean = boxOf(mask(pet), W, H)!, specks = boxOf(mask((x, y) => pet(x, y) || (x === 2 && y < 3) || (x === 94 && y > 125)), W, H)!;
  expect(Math.abs(specks.x0 - clean.x0)).toBeLessThan(0.03);
  expect(Math.abs(specks.x1 - clean.x1)).toBeLessThan(0.03);
  expect(Math.abs(specks.y0 - clean.y0)).toBeLessThan(0.03);
});
