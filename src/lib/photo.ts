// One photo, chosen by the person, turned upright and read as pixels. It is never uploaded and never kept.
import { AlphaType, ColorType, FilterMode, MipmapMode, Skia, type SkImage } from '@shopify/react-native-skia';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { CutOut } from '../../modules/cut-out';
import type { Picture } from './chart';
import { type Box, boxOf } from './frame';
import { dropTemp } from './temp';
import { AppError } from './error-words';

export const PHOTO_FAILED = "That photo couldn't be opened. Nothing was changed. Try another, or save a fresh copy of it to Photos first.";
const LONGEST = 1600;

/** `uri` is the app's own temporary copy, which the cut-out reads. */
export type Photo = { img: SkImage; uri: string };

let picking = 0, asked = 0; // which request is open; 0 for none
/** Gives up on a photo that never arrives. If it turns up later it is thrown away. */
export function stopPicking() { picking = 0; }

/** The phone's own picker; null when cancelled or given up on. One at a time. */
export async function pickPhoto(): Promise<Photo | null> {
  if (picking) return null;
  const mine = picking = ++asked;
  try {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    const a = r.canceled ? null : r.assets?.[0];
    if (!a) return null;
    try {
      if (picking !== mine) return null;
      const photo = await openPhoto(a.uri);
      if (picking === mine) return photo;
      dropTemp(photo.uri);
      return null;
    } finally { dropTemp(a.uri); }
  } catch (e) {
    console.warn('photo', e);
    if (picking !== mine) return null;
    throw new AppError(PHOTO_FAILED);
  } finally { if (picking === mine) picking = 0; }
}

export async function openPhoto(uri: string): Promise<Photo> {
  // Saved afresh: sideways photos come out upright, and every format comes out as one Skia can read.
  // Shrunk while it is read, so a 48-megapixel photo is never held in memory whole.
  const out = await (await ImageManipulator.manipulate(uri, { maxWidth: LONGEST, maxHeight: LONGEST }).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
  try {
    const img = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(out.uri));
    if (!img) throw new Error('unreadable');
    return { img, uri: out.uri };
  } catch (e) { dropTemp(out.uri); throw e; }
}

export type Crop = { x: number; y: number; w: number; h: number };

/** Part of a picture at w by h, each pixel the average of k by k, so fine detail does not turn to speckle. */
function sample(img: SkImage, crop: Crop, w: number, h: number, k: number): Uint8Array {
  const W = w * k, H = h * k, s = Skia.Surface.Make(W, H);
  if (!s) throw new AppError(PHOTO_FAILED);
  const c = s.getCanvas();
  c.clear(Skia.Color('white'));
  c.scale(W / crop.w, H / crop.h);
  c.translate(-crop.x, -crop.y);
  c.drawImageOptions(img, 0, 0, FilterMode.Linear, MipmapMode.None);
  s.flush();
  const px = s.makeImageSnapshot().readPixels(0, 0, { width: W, height: H, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
  if (!px) throw new AppError(PHOTO_FAILED);
  const out = new Uint8Array(w * h * 3), n = k * k;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 3) {
    let r = 0, g = 0, b = 0;
    for (let v = 0; v < k; v++) for (let u = 0, q = ((y * k + v) * W + x * k) * 4; u < k; u++, q += 4) { r += px[q]; g += px[q + 1]; b += px[q + 2]; }
    out[o] = r / n + 0.5; out[o + 1] = g / n + 0.5; out[o + 2] = b / n + 0.5; // stored whole, so this rounds
  }
  return out;
}

/** The same part of the photo in plain squares, one a stitch. Quick to draw: it stands in for the chart while that is made. */
export function squares(img: SkImage, crop: Crop, wide: number): SkImage | null {
  const h = Math.max(1, Math.round((wide * crop.h) / crop.w)), s = Skia.Surface.Make(wide, h);
  if (!s) return null;
  const c = s.getCanvas();
  c.clear(Skia.Color('white'));
  c.scale(wide / crop.w, h / crop.h);
  c.translate(-crop.x, -crop.y);
  c.drawImageOptions(img, 0, 0, FilterMode.Linear, MipmapMode.Linear);
  s.flush();
  return s.makeImageSnapshot();
}

/** The chosen part of the photo at four pixels a stitch each way, which is plenty for the chart to average. */
export function pixels(img: SkImage, crop: Crop, wide: number): Picture {
  const w = wide * 4, h = Math.max(4, Math.round((w * crop.h) / crop.w));
  return { w, h, rgb: sample(img, crop, w, h, 2) };
}

/** Which stitches belong to the subject: one value a stitch, for the same part of the photo. Null when that is almost none of them. */
export function stitchesIn(mask: SkImage, crop: Crop, p: Picture, wide: number): Uint8Array | null {
  const h = Math.max(1, Math.round((wide * p.h) / p.w)), g = sample(mask, crop, wide, h, 4), out = new Uint8Array(wide * h);
  let n = 0;
  for (let i = 0; i < out.length; i++) if (g[i * 3] > 127) { out[i] = 1; n++; }
  return n > out.length * 0.03 ? out : null;
}

/** Where in the photo the subject is; null when there is hardly any of it. */
export function boxIn(mask: SkImage): Box | null {
  const w = 96, h = Math.max(1, Math.round((w * mask.height()) / mask.width()));
  const g = sample(mask, { x: 0, y: 0, w: mask.width(), h: mask.height() }, w, h, 2);
  return boxOf(Uint8Array.from({ length: w * h }, (_, i) => (g[i * 3] > 127 ? 1 : 0)), w, h);
}

/** The main subject, found on the phone by Apple's own cut-out (iOS 17 and later); null when there is none to find. */
export async function subjectOf(p: Photo): Promise<SkImage | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = Promise.resolve().then(() => CutOut?.subject(p.uri));
  // The app's own copy goes when Apple's search has finished with it, which may be after the wait below is over.
  const drop = () => dropTemp(p.uri);
  void search.then(drop, drop);
  try {
    // Apple's search has no time limit of its own. After ten seconds the chart is offered without it.
    const b64 = await Promise.race([search, new Promise<null>((go) => { timer = setTimeout(() => go(null), 10000); })]);
    return b64 ? Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(b64)) : null;
  } catch (e) { console.warn('cut-out', e); return null; } // the chart simply keeps its background
  finally { clearTimeout(timer); }
}
