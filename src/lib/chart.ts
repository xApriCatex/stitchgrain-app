'worklet';
// Photo to cross-stitch chart, all on the phone. The method was settled in research/craft-apps/proto/a7.py and judged
// blind on everyday photos; this is the same method, and chart.test.ts holds it to that script's results.
//
//   calm      light smoothing that keeps edges, then the colour alone is calmed again so a blush is not a patch
//   pick      a small set of real threads that suits the whole photo
//   smooth    each stitch weighs its own colour against its neighbours, less where the photo has detail
//   settle    a patch the photo itself does not show melts into the colour around it
//   spare     nobody buys a skein for a handful of stitches

export type Thread = { code: string; name: string; hex: string };
export type Picture = { w: number; h: number; rgb: Uint8Array | Uint8ClampedArray };
export type Chart = {
  w: number;
  h: number;
  /** For each stitch, a place in `threads`, or -1 for bare fabric. */
  cells: Int16Array;
  /** Places in the thread list that was passed in, most used first. */
  threads: number[];
  counts: number[];
  /** Middle lightness (0-100) and share of fine detail (0-1): the photo tip is built on these. */
  light: number;
  busy: number;
};

type Lab = Float32Array; // three numbers a colour

const rad = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function toLab(rgb: ArrayLike<number>): Lab {
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const out = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const r = lin[rgb[i]], g = lin[rgb[i + 1]], b = lin[rgb[i + 2]];
    const y = 0.212671 * r + 0.71516 * g + 0.072169 * b;
    const fx = f((0.412453 * r + 0.35758 * g + 0.180423 * b) / 0.950456);
    const fy = f(y);
    const fz = f((0.019334 * r + 0.119193 * g + 0.950227 * b) / 1.088754);
    out[i] = y > 0.008856 ? 116 * fy - 16 : 903.3 * y;
    out[i + 1] = 500 * (fx - fy);
    out[i + 2] = 200 * (fy - fz);
  }
  return out;
}

/** CIEDE2000: how different two colours look to a person. */
export function apart(L1: number, a1: number, b1: number, L2: number, a2: number, b2: number): number {
  const C = (Math.sqrt(a1 * a1 + b1 * b1) + Math.sqrt(a2 * a2 + b2 * b2)) / 2;
  const C7 = C ** 7;
  const G = 0.5 * (1 - Math.sqrt(C7 / (C7 + 6103515625)));
  const x1 = a1 * (1 + G), x2 = a2 * (1 + G);
  const C1 = Math.sqrt(x1 * x1 + b1 * b1), C2 = Math.sqrt(x2 * x2 + b2 * b2);
  let h1 = C1 === 0 ? 0 : Math.atan2(b1, x1) / rad;
  let h2 = C2 === 0 ? 0 : Math.atan2(b2, x2) / rad;
  if (h1 < 0) h1 += 360;
  if (h2 < 0) h2 += 360;
  const both = C1 * C2 !== 0;
  let dh = both ? h2 - h1 : 0;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cm = (C1 + C2) / 2;
  let hm = h1 + h2;
  if (both) {
    if (Math.abs(h1 - h2) > 180) hm += hm < 360 ? 360 : -360;
    hm /= 2;
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad)
    - 0.2 * Math.cos((4 * hm - 63) * rad);
  const l = (Lm - 50) ** 2;
  const SL = 1 + (0.015 * l) / Math.sqrt(20 + l);
  const SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * T;
  const Cm7 = Cm ** 7;
  const RT = -2 * Math.sqrt(Cm7 / (Cm7 + 6103515625)) * Math.sin(60 * rad * Math.exp(-(((hm - 275) / 25) ** 2)));
  const p = (L2 - L1) / SL, q = (C2 - C1) / SC, r = dH / SH;
  return Math.sqrt(Math.max(p * p + q * q + r * r + RT * q * r, 0));
}

/**
 * How wrong a thread looks in place of a colour from the photo. The standard formula forgives a rust red turning crimson
 * and a grey wall turning green, and in a chart those are the first things people see, so they are counted again on top.
 */
export function wrong(aL: number, aa: number, ab: number, bL: number, ba: number, bb: number): number {
  const c2 = (aa - ba) ** 2 + (ab - bb) ** 2;
  const ca = Math.sqrt(aa * aa + ab * ab), cb = Math.sqrt(ba * ba + bb * bb);
  const turn2 = Math.max(c2 - (ca - cb) ** 2, 0);
  const more = Math.max(cb - ca - 3, 0) * clamp((14 - ca) / 8, 0, 1);
  const green = Math.max(3 * Math.min(aa, 0) - ba - 2, 0);
  const e = apart(aL, aa, ab, bL, ba, bb);
  return Math.sqrt(e * e + 0.09 * c2 + 0.36 * turn2 + 0.3025 * more * more + 1.21 * green * green);
}

/** Shrinks to exactly w by h, every source pixel counted by how much of it lands in the stitch. */
export function shrink(p: Picture, w: number, h: number): Picture {
  if (p.w === w && p.h === h) return p;
  const spans = (from: number, to: number) => {
    const k = from / to;
    return Array.from({ length: to }, (_, i) => {
      const s = i * k, e = Math.min((i + 1) * k, from);
      const first = Math.min(Math.floor(s), from - 1), last = Math.max(Math.min(Math.ceil(e), from), first + 1);
      const part: number[] = [];
      for (let j = first; j < last; j++) part.push(Math.max(Math.min(j + 1, e) - Math.max(j, s), 1e-6));
      return { first, part };
    });
  };
  const xs = spans(p.w, w), ys = spans(p.h, h);
  const rgb = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      const X = xs[x], Y = ys[y];
      for (let j = 0; j < Y.part.length; j++) {
        for (let i = 0; i < X.part.length; i++) {
          const k = Y.part[j] * X.part[i], o = ((Y.first + j) * p.w + X.first + i) * 3;
          r += p.rgb[o] * k; g += p.rgb[o + 1] * k; b += p.rgb[o + 2] * k; n += k;
        }
      }
      const o = (y * w + x) * 3;
      rgb[o] = r / n; rgb[o + 1] = g / n; rgb[o + 2] = b / n;
    }
  }
  return { w, h, rgb };
}

const mirror = (i: number, n: number) => (n === 1 ? 0 : i < 0 ? Math.min(-i, n - 1) : i >= n ? Math.max(2 * n - 2 - i, 0) : i);

/** mirror() for every place from r before the start to r past the end, so the loops below only look it up. */
function mirrored(n: number, r: number): Int32Array {
  const m = new Int32Array(n + 2 * r);
  for (let i = 0; i < m.length; i++) m[i] = mirror(i - r, n);
  return m;
}

/** Smooths within a colour but not across an edge. */
function calm(src: ArrayLike<number>, w: number, h: number, r: number, near: number, wide: number): Float32Array {
  const out = new Float32Array(src.length);
  const dx: number[] = [], dy: number[] = [], far: number[] = []; // dx and dy are moved on by r, for the lists of places
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      dx.push(x + r); dy.push(y + r); far.push(Math.exp((-0.5 * (x * x + y * y)) / (wide * wide)));
    }
  }
  const all = dx.length, half = all >> 1, k = -0.5 / (near * near), xs = mirrored(w, r), ys = mirrored(h, r);
  // Two stitches weigh on each other equally, so each pair is worked out once: a stitch keeps its weights with those after it.
  const kept = new Float64Array(w * h * half);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const me = y * w + x, o = me * 3, p = src[o], q = src[o + 1], s = src[o + 2];
      const inside = y >= r && x >= r && x < w - r;
      let a = 0, b = 0, c = 0, n = 0;
      for (let i = 0; i < all; i++) {
        const at = ys[y + dy[i]] * w + xs[x + dx[i]], m = at * 3, u = src[m], v = src[m + 1], z = src[m + 2];
        let g: number;
        if (inside && i < half) g = kept[at * half + half - 1 - i];
        else {
          const du = u - p, dv = v - q, dz = z - s;
          const d = (du < 0 ? -du : du) + (dv < 0 ? -dv : dv) + (dz < 0 ? -dz : dz);
          g = far[i] * Math.exp(d * d * k);
          if (i > half) kept[me * half + i - half - 1] = g;
        }
        a += u * g; b += v * g; c += z * g; n += g;
      }
      out[o] = a / n; out[o + 1] = b / n; out[o + 2] = c / n;
    }
  }
  return out;
}

function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.round(sigma * 8 + 1) >> 1;
  const g: number[] = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp((-0.5 * i * i) / (sigma * sigma)); g.push(v); sum += v; }
  const mid = new Float32Array(src.length), out = new Float32Array(src.length), xs = mirrored(w, r), ys = mirrored(h, r), n = g.length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = 0; i < n; i++) v += src[y * w + xs[x + i]] * g[i];
      mid[y * w + x] = v / sum;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = 0; i < n; i++) v += mid[ys[y + i] * w + x] * g[i];
      out[y * w + x] = v / sum;
    }
  }
  return out;
}

/** An even draw of the photo's stitches, the weighty ones more often. */
function draw(on: number[], weight: Float32Array, size: number, rnd: () => number): number[] {
  let all = 0;
  for (const i of on) all += weight[i];
  const out: number[] = [];
  let run = weight[on[0]];
  for (let s = 0, j = 0; s < size; s++) {
    const t = ((s + rnd()) / size) * all;
    while (j < on.length - 1 && run < t) run += weight[on[++j]];
    out.push(on[j]);
  }
  return out;
}

/** Groups of similar colours: the photo's own palette, before any thread is chosen. */
function groups(lab: Lab, on: number[], k: number, rnd: () => number): number[][] {
  const size = on.length, pts = new Float64Array(size * 3);
  for (let j = 0; j < size; j++) for (let c = 0; c < 3; c++) pts[j * 3 + c] = lab[on[j] * 3 + c];
  let best: number[][] = [], least = Infinity;
  for (let go = 0; go < 2; go++) {
    const c = new Float64Array(k * 3), near = new Float64Array(size).fill(Infinity);
    let made = 0;
    const add = (j: number) => { for (let x = 0; x < 3; x++) c[made * 3 + x] = pts[j * 3 + x]; made++; };
    add(Math.floor(rnd() * size));
    while (made < k) {
      const o = (made - 1) * 3, c0 = c[o], c1 = c[o + 1], c2 = c[o + 2];
      let all = 0;
      for (let j = 0, p = 0; j < size; j++, p += 3) {
        const x = pts[p] - c0, y = pts[p + 1] - c1, z = pts[p + 2] - c2, v = x * x + y * y + z * z;
        if (v < near[j]) near[j] = v;
        all += near[j];
      }
      if (all <= 0) break;
      let t = rnd() * all, j = 0;
      while (j < size - 1 && (t -= near[j]) > 0) j++;
      add(j);
    }
    let total = 0;
    for (let turn = 0; turn < 25; turn++) {
      const sum = new Float64Array(made * 4), was = total;
      total = 0;
      for (let j = 0, p = 0; j < size; j++, p += 3) {
        const p0 = pts[p], p1 = pts[p + 1], p2 = pts[p + 2];
        let b = 0, d = Infinity;
        for (let m = 0, o = 0; m < made; m++, o += 3) {
          const x = p0 - c[o], y = p1 - c[o + 1], z = p2 - c[o + 2], v = x * x + y * y + z * z;
          if (v < d) { d = v; b = m; }
        }
        const s = b * 4;
        sum[s] += p0; sum[s + 1] += p1; sum[s + 2] += p2; sum[s + 3]++;
        total += d;
      }
      for (let m = 0; m < made; m++) if (sum[m * 4 + 3] > 0) for (let x = 0; x < 3; x++) c[m * 3 + x] = sum[m * 4 + x] / sum[m * 4 + 3];
      if (turn > 0 && was - total < was * 0.0005) break;
    }
    if (total < least) { least = total; best = Array.from({ length: made }, (_, m) => [c[m * 3], c[m * 3 + 1], c[m * 3 + 2]]); }
  }
  return best;
}

/** At most k threads for this photo: snap the photo's groups to threads, fill the gaps, then swap while it helps. */
function pick(lab: Lab, on: number[], weight: Float32Array, every: Lab, k: number): number[] {
  const rnd = random(1), own = groups(lab, draw(on, weight, Math.min(4000, on.length * 2), rnd), k, rnd);
  // Threads nowhere near any colour in the photo are never in the running.
  const near = Array.from({ length: every.length / 3 }, (_, i) => {
    let d = Infinity;
    for (const c of own) d = Math.min(d, (c[0] - every[i * 3]) ** 2 + (c[1] - every[i * 3 + 1]) ** 2 + (c[2] - every[i * 3 + 2]) ** 2);
    return { i, d };
  });
  const short = near.sort((a, b) => a.d - b.d || a.i - b.i).slice(0, Math.max(150, k * 4)).map((x) => x.i);
  const P = new Float32Array(short.flatMap((i) => [every[i * 3], every[i * 3 + 1], every[i * 3 + 2]]));
  const n = short.length;
  const chosen: number[] = [];
  for (const c of own) {
    let b = 0, d = Infinity;
    for (let i = 0; i < n; i++) { const v = wrong(c[0], c[1], c[2], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (v < d) { d = v; b = i; } }
    if (!chosen.includes(b)) chosen.push(b);
  }
  const some = draw(on, weight, Math.min(1200, on.length * 2), rnd), size = some.length;
  const D = new Float32Array(size * n);
  for (let s = 0; s < size; s++) {
    const o = some[s] * 3;
    for (let i = 0; i < n; i++) { const v = wrong(lab[o], lab[o + 1], lab[o + 2], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); D[s * n + i] = v * v; }
  }
  const nearest = (set: number[]) => {
    const b = new Float32Array(size).fill(1e9);
    for (let s = 0; s < size; s++) for (const i of set) if (D[s * n + i] < b[s]) b[s] = D[s * n + i];
    return b;
  };
  const gains = (b: Float32Array) => {
    const g = new Float64Array(n);
    for (let s = 0; s < size; s++) { const v = b[s], o = s * n; for (let i = 0; i < n; i++) if (D[o + i] < v) g[i] += v - D[o + i]; }
    let top = 0;
    for (let i = 1; i < n; i++) if (g[i] > g[top]) top = i;
    return { top, gain: g[top], at: g };
  };
  while (chosen.length < k) {
    const b = nearest(chosen), g = gains(b);
    let left = 0;
    for (const v of b) left += v;
    if (g.gain <= 0 || g.gain < 0.002 * left) break;
    chosen.push(g.top);
  }
  for (let turn = 0; turn < 3; turn++) {
    let moved = false, stale = true;
    // The nearest and next nearest chosen thread to each stitch: with one taken away, the answer is the one or the other.
    const first = new Int16Array(size), near1 = new Float32Array(size), near2 = new Float32Array(size);
    for (let i = 0; i < chosen.length; i++) {
      if (stale) {
        near1.fill(1e9); near2.fill(1e9); stale = false;
        for (let s = 0; s < size; s++) for (let c = 0; c < chosen.length; c++) {
          const v = D[s * n + chosen[c]];
          if (v < near1[s]) { near2[s] = near1[s]; near1[s] = v; first[s] = c; } else if (v < near2[s]) near2[s] = v;
        }
      }
      const b = new Float32Array(size);
      for (let s = 0; s < size; s++) b[s] = first[s] === i ? near2[s] : near1[s];
      const g = gains(b);
      if (!chosen.includes(g.top) && g.gain > g.at[chosen[i]]) { chosen[i] = g.top; moved = true; stale = true; }
    }
    if (!moved) break;
  }
  return chosen.map((i) => short[i]);
}

const SIDE_Y = [0, 1, 0, -1, 1, 1, -1, -1], SIDE_X = [1, 0, -1, 0, 1, -1, 1, -1], SIDE_PULL = [1, 1, 1, 1, 0.4, 0.4, 0.4, 0.4];

/** `row` says where in `d` a stitch's answers are: how wrong each of the k threads looks for its colour. */
function smooth(d: Float32Array, row: Int32Array, l: Int16Array, w: number, h: number, k: number, keep: Float32Array) {
  const q = new Float32Array(k);
  for (let turn = 0; turn < 4; turn++) {
    let moved = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, me = l[i], o = row[i];
        if (me < 0) continue;
        for (let c = 0; c < k; c++) q[c] = d[o + c];
        const pull = 1.1 * (1 - 0.75 * keep[i]);
        for (let s = 0; s < 8; s++) {
          const yy = y + SIDE_Y[s], xx = x + SIDE_X[s];
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          const n = l[yy * w + xx];
          if (n >= 0) q[n] -= pull * SIDE_PULL[s];
        }
        let b = 0;
        for (let c = 1; c < k; c++) if (q[c] < q[b]) b = c;
        if (b !== me) { l[i] = b; moved++; }
      }
    }
    if (moved < w * h * 0.002) break;
  }
}

/** Every patch of one colour joined edge to edge. */
export function patches(l: Int16Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(l.length), out: number[][] = [];
  for (let s = 0; s < l.length; s++) {
    if (seen[s] || l[s] < 0) continue;
    const list = [s];
    seen[s] = 1;
    for (let j = 0; j < list.length; j++) {
      const i = list[j], x = i % w;
      const go = (n: number) => { if (!seen[n] && l[n] === l[s]) { seen[n] = 1; list.push(n); } };
      if (x > 0) go(i - 1);
      if (x < w - 1) go(i + 1);
      if (i >= w) go(i - w);
      if (i < (h - 1) * w) go(i + w);
    }
    out.push(list);
  }
  return out;
}

function settle(l: Int16Array, lab: Lab, d: Float32Array, row: Int32Array, w: number, h: number, k: number, keep: Float32Array) {
  const mark = new Int32Array(l.length), votes = new Int32Array(k);
  let stamp = 0;
  for (let turn = 0; turn < 6; turn++) {
    let moved = 0;
    const list = patches(l, w, h).sort((a, b) => a.length - b.length);
    for (const me of list) {
      const size = me.length;
      if (size > 0.04 * w * h) break;
      const was = l[me[0]];
      let whole = true;
      for (let j = 1; j < size; j++) if (l[me[j]] !== was) { whole = false; break; }
      if (!whole) continue;
      const mine = ++stamp, rim = ++stamp, touched = ++stamp, ring: number[] = [];
      for (let j = 0; j < size; j++) mark[me[j]] = mine;
      votes.fill(0);
      for (let j = 0; j < size; j++) {
        const i = me[j], x = i % w, y = (i - x) / w;
        const x0 = x > 3 ? x - 3 : 0, x1 = x + 3 < w ? x + 3 : w - 1, y1 = y + 3 < h ? y + 3 : h - 1;
        for (let yy = y > 3 ? y - 3 : 0; yy <= y1; yy++) {
          for (let xx = x0, n = yy * w + x0; xx <= x1; xx++, n++) {
            const m = mark[n];
            if (m === mine || m === touched || l[n] < 0) continue;
            if (m !== rim) { mark[n] = rim; ring.push(n); }
            if (yy - y < 2 && y - yy < 2 && xx - x < 2 && x - xx < 2) { mark[n] = touched; if (l[n] !== was) votes[l[n]]++; }
          }
        }
      }
      let to = -1, most = 0;
      for (let c = 0; c < k; c++) if (votes[c] > most) { to = c; most = votes[c]; }
      if (to < 0) continue;
      let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, n = 0, worse = 0, detail = 0;
      for (let j = 0; j < size; j++) {
        const i = me[j], o = i * 3, r = row[i];
        a0 += lab[o]; a1 += lab[o + 1]; a2 += lab[o + 2];
        worse += d[r + to] - d[r + was]; detail += keep[i];
      }
      for (let j = 0; j < ring.length; j++) if (l[ring[j]] === to) { const o = ring[j] * 3; b0 += lab[o]; b1 += lab[o + 1]; b2 += lab[o + 2]; n++; }
      const limit = (size <= 2 ? 11 : size <= 12 ? 8 : size <= 60 ? 6 : 4.5) * (1 - (0.65 * detail) / size);
      if (worse / size < limit && apart(a0 / size, a1 / size, a2 / size, b0 / n, b1 / n, b2 / n) < limit) {
        for (let j = 0; j < size; j++) l[me[j]] = to;
        moved++;
      }
    }
    if (!moved) break;
  }
}

export type Options = { wide: number; most: number; /** One per stitch; 0 is left as bare fabric. */ mask?: Uint8Array };

export function makeChart(photo: Picture, threads: Thread[], { wide, most, mask }: Options): Chart {
  const w = wide, h = Math.max(1, Math.round((photo.h * w) / photo.w)), all = w * h;
  const small = shrink(photo, w, h);
  let lab = toLab(Uint8ClampedArray.from(calm(small.rgb, w, h, 2, 14, 3)));
  const L = new Float32Array(all);
  for (let i = 0; i < all; i++) L[i] = lab[i * 3];
  const soft = blur(L, w, h, 2.5);
  // Edges are judged before the colour is calmed; calming never touches light and shade.
  const keep = blur(L.map((v, i) => Math.abs(v - soft[i])), w, h, 0.7).map((v) => clamp(v / 9, 0, 1));
  for (let t = 0; t < 2; t++) {
    const c = calm(lab, w, h, 4, 13, 4);
    for (let i = 0; i < all; i++) c[i * 3] = lab[i * 3];
    lab = c;
  }
  const on: number[] = [];
  for (let i = 0; i < all; i++) if (!mask || mask[i]) on.push(i);
  const cells = new Int16Array(all).fill(-1);
  if (!on.length) return { w, h, cells, threads: [], counts: [], light: 0, busy: 0 };

  const weight = new Float32Array(all);
  let detail = 0;
  for (const i of on) {
    weight[i] = Math.round(1 + 2 * keep[i] + clamp(Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]) / 30, 0, 2));
    detail += keep[i];
  }
  const P = toLab(threads.flatMap((t) => [1, 3, 5].map((i) => parseInt(t.hex.slice(i, i + 2), 16))));
  const use = pick(lab, on, weight, P, Math.min(most, threads.length)), k = use.length;
  // Stitches within half a step of each other on every axis cannot be told apart: one answer serves them all.
  const known = new Map<number, number>(), row = new Int32Array(all), seen: number[] = [];
  for (const i of on) {
    const l2 = Math.round(lab[i * 3] * 2), a2 = Math.round(lab[i * 3 + 1] * 2), b2 = Math.round(lab[i * 3 + 2] * 2);
    const key = (l2 * 1024 + a2 + 512) * 1024 + b2 + 512;
    let at = known.get(key);
    if (at === undefined) { at = known.size * k; known.set(key, at); seen.push(l2 / 2, a2 / 2, b2 / 2); }
    row[i] = at;
  }
  const d = new Float32Array(known.size * k), best = new Int16Array(known.size);
  for (let r = 0; r < best.length; r++) {
    let b = 0;
    for (let c = 0; c < k; c++) {
      const o = use[c] * 3;
      d[r * k + c] = wrong(seen[r * 3], seen[r * 3 + 1], seen[r * 3 + 2], P[o], P[o + 1], P[o + 2]);
      if (d[r * k + c] < d[r * k + b]) b = c;
    }
    best[r] = b;
  }
  for (const i of on) cells[i] = best[row[i] / k];
  smooth(d, row, cells, w, h, k, keep);
  settle(cells, lab, d, row, w, h, k, keep);

  const gone = new Set<number>(), few = Math.max(8, on.length * 0.0012);
  const count = () => { const n = new Array<number>(k).fill(0); for (const i of on) n[cells[i]]++; return n; };
  for (;;) {
    const n = count();
    const left = n.map((_, c) => c).filter((c) => n[c] > 0);
    const least = left.reduce((a, b) => (n[b] < n[a] ? b : a));
    if (left.length < 2 || n[least] >= few) break;
    gone.add(least);
    for (const i of on) {
      if (cells[i] !== least) continue;
      let b = -1;
      for (let c = 0; c < k; c++) if (!gone.has(c) && (b < 0 || d[row[i] + c] < d[row[i] + b])) b = c;
      cells[i] = b;
    }
  }
  const n = count(), order = n.map((_, c) => c).filter((c) => n[c] > 0).sort((a, b) => n[b] - n[a] || a - b);
  const place = new Map(order.map((c, i) => [c, i]));
  for (const i of on) cells[i] = place.get(cells[i])!;
  const lights = on.map((i) => L[i]).sort((a, b) => a - b);
  return { w, h, cells, threads: order.map((c) => use[c]), counts: order.map((c) => n[c]), light: lights[lights.length >> 1], busy: detail / on.length };
}
