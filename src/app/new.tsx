// A new pattern: choose a photo, frame it, see the chart change as the size and number of threads change, keep it.
import { Canvas, Group, Image, type SkImage } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { Finished } from '@/components/finished';
import { Body, Button, Chip, Chips, Field, H2, Muted, Pair, Screen, Segmented } from '@/components/ui';
import { today } from '@/lib/dates';
import { pack, type Pattern, size, tidyName } from '@/lib/model';
import { type Crop, pickPhoto, pixels, stitchesIn, stopPicking, subjectOf } from '@/lib/photo';
import { usePro } from '@/lib/pro';
import { noteFirstKept } from '@/lib/rate';
import { addPattern, canKeepMore, useData } from '@/lib/store';
import { say } from '@/lib/words';
import { chartOf, type Made, tip } from '@/lib/work';
import { useC } from '@/theme';
import { errorWords } from '@/lib/error-words';

type Frame = 'whole' | 'square' | 'tall' | 'wide';
const FRAMES: [Frame, string][] = [['whole', 'Whole'], ['square', 'Square'], ['tall', 'Tall'], ['wide', 'Wide']];
const SIZES: [string, string][] = [['80', 'Small'], ['120', 'Medium'], ['160', 'Large']];
const MAKING = 'Making the chart…';
const OPENING = 'Opening the photo…';
const BROKE = "The chart couldn't be made. Nothing was lost.";
const MISSED = 'The main subject is hardly in this frame, so the background is still in the chart. Go back and frame the subject to leave the background bare.';
const THREADS = [10, 20, 30, 40];

/** Width over height of the frame. A very long photo is trimmed to one that still makes a sensible chart. */
const shapeOf = (f: Frame, img: SkImage) => (f === 'square' ? 1 : f === 'tall' ? 0.8 : f === 'wide' ? 1.25 : Math.max(0.5, Math.min(2, img.width() / img.height())));

export default function New() {
  const c = useC();
  const d = useData();
  const { pro } = usePro();
  const win = useWindowDimensions();
  const [img, setImg] = useState<SkImage | null>(null);
  const [mask, setMask] = useState<SkImage | null>(null); // the subject, once the phone has found one
  const [ground, setGround] = useState<'keep' | 'leave'>('keep');
  const [frame, setFrame] = useState<Frame>('whole');
  const [at, setAt] = useState({ zoom: 1, x: 0.5, y: 0.5 }); // the frame's middle, as a share of the photo
  const [wide, setWide] = useState('120');
  const [most, setMost] = useState(20);
  const [name, setName] = useState('');
  const [step, setStep] = useState<'frame' | 'chart'>('frame');
  const [made, setMade] = useState<{ key: string; chart: Made; missed: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [serial, setSerial] = useState(0); // which photo a chart was made from
  const [id] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`);
  const [opening, setOpening] = useState(false); // the picker is up, or iOS is still fetching the photo chosen in it
  const [again, setAgain] = useState(0);
  const turn = useRef(0), photo = useRef(0), request = useRef(0);

  const crop = useMemo<Crop | null>(() => {
    if (!img) return null;
    const iw = img.width(), ih = img.height(), k = shapeOf(frame, img);
    const w = Math.min(iw, ih * k) / at.zoom, h = w / k;
    const mid = (v: number, part: number, all: number) => Math.max(0, Math.min(all - part, v * all - part / 2));
    return { w, h, x: mid(at.x, w, iw), y: mid(at.y, h, ih) };
  }, [img, frame, at]);
  const key = crop && step === 'chart' ? [serial, crop.x, crop.y, crop.w, crop.h, wide, most, ground, again].join() : null;

  useEffect(() => {
    const mine = ++turn.current; // only the newest request may land, and none once the page goes back to the photo
    if (!key || !img || !crop || made?.key === key) return; // the same chart again needs no second making
    // A photo that cannot be read fails inside the promise, so it is caught with the rest.
    Promise.resolve().then(() => {
      const px = pixels(img, crop, Number(wide));
      const only = ground === 'leave' && mask ? stitchesIn(mask, crop, px, Number(wide)) : undefined;
      return chartOf(px, Number(wide), most, only ?? undefined).then((chart) => ({ key, chart, missed: only === null }));
    })
      .then((next) => { if (turn.current === mine) { setMade(next); setFailed(null); } })
      .catch((e) => { console.warn('chart', e); if (turn.current === mine) setFailed(key); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key names everything the chart depends on

  // VoiceOver does not read a change on the page by itself (a live region is Android's).
  const spoken = !key ? null : failed === key ? BROKE : made?.key === key ? (made.missed ? MISSED : 'The chart is ready.') : MAKING;
  useEffect(() => { if (spoken) AccessibilityInfo.announceForAccessibility(spoken); }, [spoken, key]);

  const choose = async () => {
    if (opening) return;
    const asked = ++request.current;
    setOpening(true);
    try {
      const next = await pickPhoto();
      if (!next) return;
      const mine = ++photo.current;
      setMask(null); setGround('keep'); setSerial(mine);
      void subjectOf(next).then((m) => { if (photo.current === mine) setMask(m); });
      setImg(next.img); setAt({ zoom: 1, x: 0.5, y: 0.5 }); setStep('frame'); setMade(null);
    } catch (e) { notify("Couldn't open the photo", errorWords(e)); }
    finally { if (request.current === asked) setOpening(false); }
  };
  const stopWaiting = () => { request.current++; stopPicking(); setOpening(false); };
  useEffect(() => stopPicking, []); // leaving the page gives up too

  const pattern = useMemo<Pattern | null>(() => (made ? { id, name: 'My pattern', made: today(), w: made.chart.w, h: made.chart.h,
    cells: pack(made.chart.cells), threads: made.chart.codes, count: 14 } : null), [made, id]);

  if (!img || !crop) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <H2>Start with a photo</H2>
        <Body>Clear, bright photos with one main subject stitch best: a pet, a face close up, a house, a boat.</Body>
        <Button label={opening ? OPENING : 'Choose a photo'} big disabled={opening} onPress={() => { void choose(); }} hint="Opens your photos. Stitchgrain sees only the one you choose." />
        {opening ? <><Muted>A photo kept in iCloud can take a minute to arrive.</Muted><Button label="Stop waiting" kind="quiet" onPress={stopWaiting} /></> : null}
        <Muted>The photo is never uploaded, and Stitchgrain does not keep a copy of it.</Muted>
      </Screen>
    );
  }

  if (step === 'frame') {
    const k = crop.w / crop.h, width = Math.min(win.width - 32, 600, win.height * 0.5 * k), height = width / k;
    const part = width / crop.w; // points for each pixel of the photo
    const nudge = (dx: number, dy: number) => setAt((a) => ({ ...a, x: (crop.x + crop.w / 2 - dx / part) / img.width(), y: (crop.y + crop.h / 2 - dy / part) / img.height() }));
    const zoomTo = (z: number) => setAt({ zoom: Math.max(1, Math.min(6, z)), x: (crop.x + crop.w / 2) / img.width(), y: (crop.y + crop.h / 2) / img.height() });
    const drag = Gesture.Pan().runOnJS(true).onChange((e) => nudge(e.changeX, e.changeY));
    const pinch = Gesture.Pinch().runOnJS(true).onChange((e) => zoomTo(at.zoom * e.scaleChange));
    return (
      // The photo is held above the scrolling part, so a drag up or down always moves the photo and never the page.
      <Screen edges={['left', 'right', 'bottom']} held={
        <GestureDetector gesture={Gesture.Simultaneous(drag, pinch)}>
          <View style={{ width, height, alignSelf: 'center', marginTop: 8 }} testID="frame" accessible accessibilityRole="adjustable" accessibilityLabel="Your photo in its frame"
            accessibilityActions={[{ name: 'increment', label: 'Closer' }, { name: 'decrement', label: 'Further away' }]}
            onAccessibilityAction={(e) => zoomTo(at.zoom * (e.nativeEvent.actionName === 'increment' ? 1.25 : 0.8))}>
            <Canvas style={{ width, height }}>
              <Group transform={[{ scale: part }, { translateX: -crop.x }, { translateY: -crop.y }]}>
                <Image image={img} x={0} y={0} width={img.width()} height={img.height()} fit="fill" />
              </Group>
            </Canvas>
          </View>
        </GestureDetector>
      }>
        <Body>Frame the part you want to stitch. Closer is better: small faces lose their features.</Body>
        <Segmented options={FRAMES} value={frame} onChange={setFrame} />
        <Pair>
          <Button label="Closer" kind="quiet" disabled={at.zoom >= 6} onPress={() => zoomTo(at.zoom * 1.25)} />
          <Button label="Further" kind="quiet" disabled={at.zoom <= 1} onPress={() => zoomTo(at.zoom * 0.8)} />
        </Pair>
        <Button label="Make the chart" big onPress={() => setStep('chart')} />
        <Button label={opening ? OPENING : 'Choose another photo'} kind="quiet" disabled={opening} onPress={() => { void choose(); }} />
        {opening ? <Button label="Stop waiting" kind="quiet" onPress={stopWaiting} /> : null}
      </Screen>
    );
  }

  const ready = made?.key === key, broke = failed === key;
  const hint = ready ? tip(made!.chart) : null;
  const s = pattern ? size(pattern) : null;
  const room = canKeepMore(d, pro);
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      {pattern ? (
        <View style={{ opacity: ready ? 1 : 0.4 }}>
          <Finished pattern={pattern} width={Math.round(Math.min(win.width - 32, 600, (win.height * 0.5 * pattern.w) / pattern.h))} label="How the finished piece will look" />
        </View>
      ) : null}
      {broke ? (
        <>
          <Body accessibilityLiveRegion="polite">{BROKE}</Body>
          <Button label="Try again" onPress={() => setAgain((n) => n + 1)} />
        </>
      ) : !ready ? (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', minHeight: 48 }} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.accent} /><Body>{MAKING}</Body>
        </View>
      ) : (
        <Body style={{ textAlign: 'center' }}>{`${pattern!.w} by ${pattern!.h} stitches, ${pattern!.threads.length} threads. About ${s!.wide.toFixed(1)} by ${s!.high.toFixed(1)} inches on 14-count fabric.`}</Body>
      )}
      {ready && made!.missed ? <Body accessibilityLiveRegion="polite">{MISSED}</Body> : null}
      {hint ? <Muted>{hint}</Muted> : null}
      {mask ? (
        <>
          <H2>Background</H2>
          <Segmented options={[['keep', 'Stitch it'], ['leave', 'Leave it bare']]} value={ground} onChange={setGround} />
        </>
      ) : null}
      <H2>Size</H2>
      <Segmented options={SIZES} value={wide} onChange={setWide} />
      <H2>Most threads</H2>
      <Chips>{THREADS.map((n) => <Chip key={n} label={String(n)} on={most === n} onPress={() => setMost(n)} hint={say('Fewer threads are quicker to stitch; more keep finer colour')} />)}</Chips>
      <H2>Name</H2>
      <Field value={name} onChangeText={setName} placeholder="Leave blank for My pattern" accessibilityLabel="Name of the pattern" maxLength={60} returnKeyType="done" />
      <Button label="Keep this pattern" big disabled={!ready}
        onPress={() => {
          if (!room) { router.push('/pro'); return; }
          if (pattern && attempt(() => addPattern({ ...pattern, name: tidyName(name) || pattern.name }), "Couldn't keep the pattern")) {
            if (!Object.keys(d.patterns).length) noteFirstKept();
            router.replace({ pathname: '/pattern/[id]', params: { id } });
          }
        }} />
      {room ? null : <Muted>You already have your free pattern. Pro keeps as many as you like.</Muted>}
      <Button label="Back to the photo" kind="quiet" onPress={() => { setFailed(null); setStep('frame'); }} />
    </Screen>
  );
}
