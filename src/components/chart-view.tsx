// The chart itself. A stitch still to do is pale and carries its symbol; a stitched one is the thread's full colour, so
// the picture appears as the work goes on.
import { AlphaType, Canvas, ColorType, FilterMode, Group, Image, MipmapMode, Path, Rect, Skia, type SkImage, type SkPath } from '@shopify/react-native-skia';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { isDone, type Pattern, placeAt, THREAD } from '@/lib/model';
import { SHAPES, symbolOf } from '@/lib/symbols';

export const FABRIC = '#f7f7f4';
const INK = '#14161c';
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** One pixel a stitch. `focus` fades every other thread; without `done` every stitch is in full colour. */
export function chartImage(p: Pattern, done?: string, focus: number | null = null): SkImage | null {
  const bare = rgbOf(FABRIC), full = p.threads.map((c) => rgbOf(THREAD.get(c)!.hex));
  const px = new Uint8Array(p.cells.length * 4);
  for (let i = 0; i < p.cells.length; i++) {
    const n = placeAt(p, i), k = n < 0 ? 0 : focus !== null && n !== focus ? 0.12 : !done || isDone(done, i) ? 1 : 0.42;
    for (let j = 0; j < 3; j++) px[i * 4 + j] = Math.round(n < 0 ? bare[j] : full[n][j] * k + 255 * (1 - k));
    px[i * 4 + 3] = 255;
  }
  return Skia.Image.MakeImage({ width: p.w, height: p.h, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque }, Skia.Data.fromBytes(px), p.w * 4);
}

/** A chart part way through, not for touching: the welcome page. */
export function ChartStill({ pattern, done, width, label }: { pattern: Pattern; done: string; width: number; label: string }) {
  const img = useMemo(() => chartImage(pattern, done), [pattern, done]);
  const height = Math.round((width * pattern.h) / pattern.w);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height, alignSelf: 'center' }}>
      <Canvas style={{ width, height }}>
        <Image image={img} x={0} y={0} width={width} height={height} fit="fill" sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }} />
        <Group transform={[{ scale: width / pattern.w }]}><Path path={lines(pattern.w, pattern.h, 10)} style="stroke" strokeWidth={pattern.w / width} color={INK} opacity={0.3} /></Group>
      </Canvas>
    </View>
  );
}

const shapes = new Map<number, SkPath>();
export function shapePath(n: number): SkPath {
  let s = shapes.get(n);
  if (!s) { s = Skia.Path.MakeFromSVGString(SHAPES[n].d) ?? Skia.Path.Make(); shapes.set(n, s); }
  return s;
}

type Window = { x0: number; y0: number; x1: number; y1: number };
const SYMBOLS_FROM = 11; // points a stitch: smaller than this a symbol is only a speck

/** The symbols in view, gathered into one drawing for each kind so thousands cost little. */
function symbols(p: Pattern, done: string, focus: number | null, v: Window) {
  const sets = new Map<number, { x: number; y: number }[]>();
  for (let y = v.y0; y < v.y1; y++) {
    for (let x = v.x0; x < v.x1; x++) {
      const i = y * p.w + x, n = placeAt(p, i);
      if (n < 0 || isDone(done, i) || (focus !== null && n !== focus)) continue;
      const s = sets.get(n);
      if (s) s.push({ x, y }); else sets.set(n, [{ x, y }]);
    }
  }
  return [...sets].map(([n, at]) => {
    const b = Skia.PathBuilder.Make(), plate = Skia.PathBuilder.Make(), s = symbolOf(n);
    for (const { x, y } of at) {
      b.addPath(shapePath(n % SHAPES.length), Skia.Matrix().translate(x + 0.14, y + 0.14).scale(0.072, 0.072));
      if (s.white) plate.addRect(Skia.XYWHRect(x + 0.08, y + 0.08, 0.84, 0.84));
    }
    return { n, path: b.build(), plate: s.white ? plate.build() : null, line: s.line ? s.line * 0.072 : 0 };
  });
}

function lines(w: number, h: number, every: number): SkPath {
  const b = Skia.PathBuilder.Make();
  for (let x = 0; x <= w; x += every) { b.moveTo(x, 0); b.lineTo(x, h); }
  for (let y = 0; y <= h; y += every) { b.moveTo(0, y); b.lineTo(w, y); }
  return b.build();
}

function hold(v: number, size: number, room: number) {
  'worklet';
  const most = Math.max(0, (size - room) / 2);
  return Math.max(-most, Math.min(most, v));
}

/** Pinch and drag to move. With `onMark`, one finger marks stitches and two fingers move. */
export function ChartView({ pattern: p, done, focus, label, onMark, onHand }: {
  pattern: Pattern; done: string; focus: number | null; label: string; onMark?: (cells: number[], end: boolean) => void;
  /** 1 when a drag, a pinch or a stroke begins, -1 when it is over. */ onHand?: (hand: 1 | -1) => void;
}) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [seen, setSeen] = useState({ zoom: 1, x: 0, y: 0 });
  const img = useMemo(() => chartImage(p, done, focus), [p, done, focus]);
  const fit = Math.min(box.w / p.w, box.h / p.h) || 1;
  const most = Math.max(1, 34 / fit);
  const zoom = useSharedValue(1), x = useSharedValue(0), y = useSharedValue(0);
  const from = useSharedValue({ zoom: 1, x: 0, y: 0, fx: 0, fy: 0 });
  const last = useSharedValue({ c: -1, r: -1 });
  const transform = useDerivedValue(() => {
    const k = fit * zoom.get();
    return [{ translateX: box.w / 2 + x.get() - (p.w * k) / 2 }, { translateY: box.h / 2 + y.get() - (p.h * k) / 2 }, { scale: k }];
  }, [fit, box.w, box.h, p.w, p.h]);
  const settle = () => { 'worklet'; scheduleOnRN(setSeen, { zoom: zoom.get(), x: x.get(), y: y.get() }); };

  const k = fit * seen.zoom;
  // A screen's margin all round, so a drag shows symbols before it ends.
  const view = useMemo<Window | null>(() => {
    if (!box.w || k < SYMBOLS_FROM) return null;
    const cx = p.w / 2 - seen.x / k, cy = p.h / 2 - seen.y / k, hw = box.w / k, hh = box.h / k;
    const in0 = (v: number, n: number) => Math.max(0, Math.min(n, Math.round(v)));
    return { x0: in0(cx - hw, p.w), x1: in0(cx + hw, p.w), y0: in0(cy - hh, p.h), y1: in0(cy + hh, p.h) };
  }, [box, k, seen, p.w, p.h]);
  const marks = useMemo(() => (view ? symbols(p, done, focus, view) : []), [view, p, done, focus]);
  const fine = useMemo(() => lines(p.w, p.h, 1), [p.w, p.h]);
  const tens = useMemo(() => lines(p.w, p.h, 10), [p.w, p.h]);

  const hand = (n: 1 | -1) => onHand?.(n);
  const down = () => { 'worklet'; scheduleOnRN(hand, 1); }, up = () => { 'worklet'; scheduleOnRN(hand, -1); };
  const pinch = Gesture.Pinch().onBegin(down)
    .onStart((e) => { from.set({ zoom: zoom.get(), x: x.get(), y: y.get(), fx: e.focalX - box.w / 2, fy: e.focalY - box.h / 2 }); })
    .onUpdate((e) => {
      const f = from.get(), z = Math.max(1, Math.min(most, f.zoom * e.scale)), r = z / f.zoom;
      const fx = e.focalX - box.w / 2, fy = e.focalY - box.h / 2; // the fingers may travel as they spread
      zoom.set(z);
      x.set(hold(fx - (f.fx - f.x) * r, p.w * fit * z, box.w));
      y.set(hold(fy - (f.fy - f.y) * r, p.h * fit * z, box.h));
    })
    .onFinalize(() => { settle(); up(); });
  const move = Gesture.Pan().maxPointers(1).onBegin(down)
    .onChange((e) => {
      x.set(hold(x.get() + e.changeX, p.w * fit * zoom.get(), box.w));
      y.set(hold(y.get() + e.changeY, p.h * fit * zoom.get(), box.h));
    })
    .onFinalize(() => { settle(); up(); });
  const report = (cells: number[], end: boolean) => onMark?.(cells, end);
  /** The stitches between the last touch and this one, so a quick stroke leaves no gaps. */
  const stroke = (tx: number, ty: number, first: boolean) => {
    'worklet';
    const s = fit * zoom.get();
    const c = Math.floor((tx - box.w / 2 - x.get()) / s + p.w / 2), r = Math.floor((ty - box.h / 2 - y.get()) / s + p.h / 2);
    const was = first || last.get().c === -1 ? { c, r } : last.get();
    if (!first && was.c === c && was.r === r) return;
    last.set({ c, r });
    const n = Math.max(Math.abs(c - was.c), Math.abs(r - was.r)), cells: number[] = [];
    for (let i = n ? 1 : 0; i <= n; i++) {
      const cc = Math.round(was.c + ((c - was.c) * i) / (n || 1)), rr = Math.round(was.r + ((r - was.r) * i) / (n || 1));
      if (cc >= 0 && cc < p.w && rr >= 0 && rr < p.h) cells.push(rr * p.w + cc);
    }
    if (cells.length) scheduleOnRN(report, cells, false);
  };
  const draw = Gesture.Pan().maxPointers(1).minDistance(6).onBegin(down)
    .onStart((e) => { stroke(e.x - e.translationX, e.y - e.translationY, true); stroke(e.x, e.y, false); })
    .onUpdate((e) => { stroke(e.x, e.y, false); })
    .onFinalize(() => { last.set({ c: -1, r: -1 }); scheduleOnRN(report, [], true); up(); }); // a stroke cut short ends too
  const tap = Gesture.Tap().onEnd((e, ok) => { if (ok) { stroke(e.x, e.y, true); last.set({ c: -1, r: -1 }); scheduleOnRN(report, [], true); } });
  const gesture = onMark ? Gesture.Simultaneous(pinch, Gesture.Exclusive(draw, tap)) : Gesture.Simultaneous(pinch, move);

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ flex: 1, overflow: 'hidden' }} testID="chart" accessible accessibilityRole="image" accessibilityLabel={label}
        onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {box.w ? (
          <Canvas style={{ flex: 1 }}>
            <Group transform={transform}>
              <Rect x={0} y={0} width={p.w} height={p.h} color={FABRIC} />
              <Image image={img} x={0} y={0} width={p.w} height={p.h} fit="fill" sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }} />
              {k >= 6 ? <Path path={fine} style="stroke" strokeWidth={0.5 / k} color={INK} opacity={0.35} /> : null}
              <Path path={tens} style="stroke" strokeWidth={1.2 / k} color={INK} opacity={k >= 6 ? 0.8 : 0.3} />
              {marks.map((m) => (
                <Group key={m.n}>
                  {m.plate ? <Path path={m.plate} color={INK} /> : null}
                  <Path path={m.path} color={m.plate ? '#ffffff' : INK} style={m.line ? 'stroke' : 'fill'} strokeWidth={m.line} />
                </Group>
              ))}
            </Group>
          </Canvas>
        ) : null}
      </View>
    </GestureDetector>
  );
}
