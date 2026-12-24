// Where the frame starts: close on the photo's main subject, once the phone has found it. Sums only, so it can be tested with no photo.

/** Part of a photo, each side as a share of the photo's own width or height. */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** The part a mask covers (1 for the subject, 0 for the rest), leaving out stray specks; null when it covers next to nothing. */
export function boxOf(mask: Uint8Array, w: number, h: number): Box | null {
  const across = new Array<number>(w).fill(0), down = new Array<number>(h).fill(0);
  let all = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) { across[i % w]++; down[Math.floor(i / w)]++; all++; }
  if (all < w * h * 0.01) return null;
  /** The first and last line, once a hundredth of the subject has been passed over at each end. */
  const ends = (n: number[]) => {
    const spare = all * 0.01;
    let a = 0, b = n.length - 1;
    for (let s = n[a]; s <= spare; s += n[a]) a++;
    for (let s = n[b]; s <= spare; s += n[b]) b--;
    return [a / n.length, (b + 1) / n.length];
  };
  const [x0, x1] = ends(across), [y0, y1] = ends(down);
  return { x0, y0, x1, y1 };
}

/** Room left on each side of the subject, as a share of its own size. */
const ROOM = 0.12;
/** Closer than this the person decides: past it a photo starts to run out of detail for the stitches. */
const CLOSEST = 3;

/**
 * The frame's middle and zoom (1 is as much of the photo as the shape allows; `k` is the shape's width over its height)
 * that hold the whole subject with a little room round it. Null when the subject already fills most of the photo: moving
 * it then would only puzzle.
 */
export function closeUp(box: Box | null, iw: number, ih: number, k: number): { zoom: number; x: number; y: number } | null {
  if (!box) return null;
  const w = (box.x1 - box.x0) * iw * (1 + 2 * ROOM), h = (box.y1 - box.y0) * ih * (1 + 2 * ROOM);
  const zoom = Math.min(CLOSEST, Math.min(iw, ih * k) / Math.max(w, h * k));
  return zoom < 1.25 ? null : { zoom, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
}
