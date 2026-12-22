// Small still pictures made once and shown as ordinary images: a list of forty live drawings would be slow on a phone.
import { FilterMode, ImageFormat, MipmapMode, PaintStyle, Skia } from '@shopify/react-native-skia';

import { chartImage, shapePath } from '@/components/chart-view';
import { type Pattern, THREAD } from './model';
import { SHAPES, symbolOf } from './symbols';
import { AppError } from './error-words';

const stills = new WeakMap<Pattern, string>();

/** The finished piece: crisp squares, six pixels a stitch. */
export function picture64(p: Pattern): string {
  const had = stills.get(p);
  if (had) return had;
  const k = 6, img = chartImage(p), s = Skia.Surface.Make(p.w * k, p.h * k);
  if (!img || !s) throw new AppError("The picture couldn't be drawn. Try again.");
  s.getCanvas().scale(k, k);
  s.getCanvas().drawImageOptions(img, 0, 0, FilterMode.Nearest, MipmapMode.None);
  s.flush();
  const uri = `data:image/png;base64,${s.makeImageSnapshot().encodeToBase64(ImageFormat.PNG, 100)}`;
  stills.set(p, uri);
  return uri;
}

/** Dark ink on light threads, white on dark ones. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14161c' : '#ffffff';
}

const swatches = new Map<string, string>();

/** A thread's colour, with its chart symbol on it when it has a place in a pattern. */
export function swatch64(code: string, place?: number): string {
  const key = `${code}:${place ?? ''}`, had = swatches.get(key);
  if (had) return had;
  const px = 128, s = Skia.Surface.Make(px, px);
  if (!s) return '';
  const c = s.getCanvas(), p = Skia.Paint(), hex = THREAD.get(code)!.hex;
  c.clear(Skia.Color(hex));
  if (place !== undefined) {
    const m = symbolOf(place), k = px / 16;
    c.translate(3 * k, 3 * k);
    c.scale(k, k);
    p.setAntiAlias(true);
    if (m.white) { p.setColor(Skia.Color('#14161c')); c.drawRect(Skia.XYWHRect(-0.6, -0.6, 11.2, 11.2), p); }
    p.setColor(Skia.Color(m.white ? '#ffffff' : inkOn(hex)));
    if (m.line) { p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(m.line); }
    c.drawPath(shapePath(place % SHAPES.length), p);
  }
  s.flush();
  const uri = `data:image/png;base64,${s.makeImageSnapshot().encodeToBase64(ImageFormat.PNG, 100)}`;
  swatches.set(key, uri);
  return uri;
}
