// A new pattern: choose a photo, frame it, see the chart change as the size and number of threads change, keep it.
import { Canvas, FilterMode, Group, Image, MipmapMode, type SkImage } from '@shopify/react-native-skia';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { Finished } from '@/components/finished';
import { Body, Button, Chip, Chips, Field, H2, Muted, Pair, Screen, Segmented, useBigText } from '@/components/ui';
import { today } from '@/lib/dates';
import { pack, type Pattern, size, tidyName } from '@/lib/model';
import { closeUp } from '@/lib/frame';
import { boxIn, type Crop, pickPhoto, pixels, squares, stitchesIn, stopPicking, subjectOf } from '@/lib/photo';
import { usePro } from '@/lib/pro';
import { noteKept, noteTrouble } from '@/lib/rate';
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
const PHOTOS = 'Opening your photos…';
const BROKE = "The chart couldn't be made. Nothing was lost.";
const MISSED = 'The main subject is hardly in this frame, so the background is still in the chart. Go back and frame the subject to leave the background bare.';
const CLOSED = 'Framed on the main subject. Tap Whole to zoom out, or drag and pinch.';
const THREADS = [10, 20, 30, 40];
/** The frame's middle, as a share of the photo, and who put it there: the page may move it only until the person has. */
type At = { zoom: number; x: number; y: number; by: 'start' | 'page' | 'person' };
const START: At = { zoom: 1, x: 0.5, y: 0.5, by: 'start' };

/** Width over height of the frame. A very long photo is trimmed to one that still makes a sensible chart. */
const shapeOf = (f: Frame, img: SkImage) => (f === 'square' ? 1 : f === 'tall' ? 0.8 : f === 'wide' ? 1.25 : Math.max(0.5, Math.min(2, img.width() / img.height())));

export default function New() {
  const c = useC();
  const d = useData();
  const { pro } = usePro();
  const win = useWindowDimensions();
  const big = useBigText();
  const [img, setImg] = useState<SkImage | null>(null);
  const [mask, setMask] = useState<SkImage | null>(null); // the subject, once the phone has found one
  const [ground, setGround] = useState<'keep' | 'leave'>('keep');
  const [frame, setFrame] = useState<Frame>('whole');
  const [at, setAt] = useState<At>(START);
  const [wide, setWide] = useState('120');
  const [most, setMost] = useState(20);
  const [name, setName] = useState('');
  const [step, setStep] = useState<'frame' | 'chart'>('frame');
  const [made, setMade] = useState<{ key: string; cut: string; chart: Made; missed: boolean } | null>(null);
  const [kept, setKept] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [serial, setSerial] = useState(0); // which photo a chart was made from
  const [id] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`);
  const nav = useNavigation();
  // "Choose a photo" was tapped on the page before: the phone's own photos open by themselves, with no second button to press.
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const [soon, setSoon] = useState(pick === '1');
  const [opening, setOpening] = useState(soon); // the picker is up or about to be, or iOS is still fetching the photo chosen in it
  const [again, setAgain] = useState(0);
  const turn = useRef(0), photo = useRef(0), request = useRef(0);

  const crop = useMemo<Crop | null>(() => {
    if (!img) return null;
    const iw = img.width(), ih = img.height(), k = shapeOf(frame, img);
    const w = Math.min(iw, ih * k) / at.zoom, h = w / k;
    const mid = (v: number, part: number, all: number) => Math.max(0, Math.min(all - part, v * all - part / 2));
    return { w, h, x: mid(at.x, w, iw), y: mid(at.y, h, ih) };
  }, [img, frame, at]);
  const cut = crop && step === 'chart' ? [serial, crop.x, crop.y, crop.w, crop.h].join() : null; // which part of which photo
  const key = cut && [cut, wide, most, ground, again].join();
  // Until the first chart of this part of the photo is there, the photo stands in for it in squares of the same size.
  const early = made?.cut !== cut;
  const stand = useMemo(() => {
    try { return cut && early && img && crop ? squares(img, crop, Number(wide)) : null; } catch { return null; }
  }, [cut, early, wide]); // eslint-disable-line react-hooks/exhaustive-deps -- `cut` names the photo and the crop

  useEffect(() => {
    const mine = ++turn.current; // only the newest request may land, and none once the page goes back to the photo
    if (!key || !cut || !img || !crop || made?.key === key) return; // the same chart again needs no second making
    // A moment first, so the squares are on the screen before the work begins, and a quick second choice starts no first chart.
    // A photo that cannot be read fails inside the promise, so it is caught with the rest.
    new Promise((r) => setTimeout(r, 60)).then(() => {
      if (turn.current !== mine) return null;
      const px = pixels(img, crop, Number(wide));
      const only = ground === 'leave' && mask ? stitchesIn(mask, crop, px, Number(wide)) : undefined;
      return chartOf(px, Number(wide), most, only ?? undefined).then((chart) => ({ key, cut, chart, missed: only === null }));
    })
      .then((next) => { if (next && turn.current === mine) { setMade(next); setFailed(null); } })
      .catch((e) => { console.warn('chart', e); noteTrouble(); if (turn.current === mine) setFailed(key); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key names everything the chart depends on

  // The foot of the page holds one button at a time, each in the last one's place. After a change the new one waits a moment, and looks
  // it: the second half of a double tap on Make the chart must not keep a chart nobody has seen. While another photo is on its way it
  // is Stop waiting, always in view: a chart of the old photo would be thrown away when the new one arrives.
  const foot = step === 'chart' ? 'keep' : opening ? 'stop' : 'make';
  const [settled, setSettled] = useState('');
  useEffect(() => { const t = setTimeout(() => setSettled(foot), 450); return () => clearTimeout(t); }, [foot]);

  // VoiceOver does not read a change on the page by itself (a live region is Android's).
  const spoken = !key ? null : failed === key ? BROKE : made?.key === key ? (made.missed ? MISSED : 'The chart is ready.') : MAKING;
  useEffect(() => { if (spoken) AccessibilityInfo.announceForAccessibility(spoken); }, [spoken, key]);
  useEffect(() => { if (at.by === 'page') AccessibilityInfo.announceForAccessibility(CLOSED); }, [at.by]);

  const open = async () => {
    const asked = ++request.current;
    setSoon(false); setOpening(true);
    try {
      const next = await pickPhoto();
      if (!next) return;
      const mine = ++photo.current;
      setMask(null); setGround('keep'); setSerial(mine);
      void subjectOf(next).then((m) => {
        if (photo.current !== mine) return;
        setMask(m);
        // Most photos hold their subject small, and a small face is a blur of a few stitches. So the frame starts on the subject.
        const near = m && closeUp(boxIn(m), next.img.width(), next.img.height(), shapeOf('whole', next.img));
        if (near) setAt((a) => (a.by === 'start' ? { ...near, by: 'page' } : a));
      }).catch((e) => console.warn('subject', e)); // the photo simply stays framed whole
      setFrame('whole'); setImg(next.img); setAt(START); setStep('frame'); setMade(null);
    } catch (e) { notify("Couldn't open the photo", errorWords(e)); }
    finally { if (request.current === asked) setOpening(false); }
  };
  const choose = () => { if (!opening) void open(); };
  const stopWaiting = () => { request.current++; stopPicking(); setSoon(false); setOpening(false); };
  useEffect(() => {
    if (!soon) return;
    // Once this page has finished sliding in: iOS can drop a picker shown over a page still moving. The browser tells nothing, so a second at most.
    const go = () => { if (!request.current) void open(); };
    const off = nav.addListener('transitionEnd' as never, go);
    const t = setTimeout(go, 1000);
    return () => { off(); clearTimeout(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the page opens
  useEffect(() => stopPicking, []); // leaving the page gives up too

  // Back from the chart is back to the photo. It used to leave the page, and the chart, the photo and the framing were gone.
  const toPhoto = () => { setFailed(null); setStep('frame'); };
  const mayLeave = usePreventRemove(step === 'chart' && !kept, toPhoto);

  const pattern = useMemo<Pattern | null>(() => (made ? { id, name: 'My pattern', made: today(), w: made.chart.w, h: made.chart.h,
    cells: pack(made.chart.cells), threads: made.chart.codes, count: 14 } : null), [made, id]);

  if (!img || !crop) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <H2>Start with a photo</H2>
        <Body>Clear, bright photos with one main subject stitch best: a pet, a face close up, a house, a boat.</Body>
        <Button label={soon ? PHOTOS : opening ? OPENING : 'Choose a photo'} big disabled={opening} onPress={choose} hint="Opens your photos. Stitchgrain sees only the one you choose." />
        {opening && !soon ? <><Muted>A photo kept in iCloud can take a minute to arrive.</Muted><Button label="Stop waiting" kind="quiet" onPress={stopWaiting} /></> : null}
        <Muted>The photo is never uploaded, and Stitchgrain does not keep a copy of it.</Muted>
      </Screen>
    );
  }

  if (step === 'frame') {
    const k = crop.w / crop.h, width = Math.min(win.width - 32, 600, win.height * (big ? 0.36 : win.height < 720 ? 0.44 : 0.5) * k), height = width / k;
    const part = width / crop.w; // points for each pixel of the photo
    const nudge = (dx: number, dy: number) => setAt((a) => ({ zoom: a.zoom, by: 'person', x: (crop.x + crop.w / 2 - dx / part) / img.width(), y: (crop.y + crop.h / 2 - dy / part) / img.height() }));
    const zoomTo = (z: number) => setAt({ by: 'person', zoom: Math.max(1, Math.min(6, z)), x: (crop.x + crop.w / 2) / img.width(), y: (crop.y + crop.h / 2) / img.height() });
    const shape = (f: Frame) => { setFrame(f); setAt((a) => ({ ...(f === 'whole' ? START : a), by: 'person' })); }; // Whole is as much of the photo as a chart can take
    const drag = Gesture.Pan().runOnJS(true).onChange((e) => nudge(e.changeX, e.changeY));
    const pinch = Gesture.Pinch().runOnJS(true).onChange((e) => zoomTo(at.zoom * e.scaleChange));
    return (
      // The photo is held above the scrolling part, so a drag up or down always moves the photo and never the page. Each step has
      // a key, so it starts at its top: with large text the chart opened as far down as the button that made it.
      <Screen key="frame" edges={['left', 'right', 'bottom']} footer={foot === 'stop'
        ? <Button key="stop" label="Stop waiting" kind="quiet" big disabled={settled !== foot} onPress={stopWaiting} />
        : <Button key="make" label="Make the chart" big disabled={settled !== foot} onPress={() => { setAt((a) => ({ ...a, by: 'person' })); setStep('chart'); }} />} held={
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
        <Body>{at.by === 'page' ? CLOSED : 'Frame the part you want to stitch. Closer is better: small faces lose their features.'}</Body>
        <Segmented options={FRAMES} value={frame} onChange={shape} />
        <Pair>
          <Button label="Closer" kind="quiet" disabled={at.zoom >= 6} onPress={() => zoomTo(at.zoom * 1.25)} />
          <Button label="Further" kind="quiet" disabled={at.zoom <= 1} onPress={() => zoomTo(at.zoom * 0.8)} />
        </Pair>
        <Button label={opening ? OPENING : 'Choose another photo'} kind="quiet" disabled={opening} onPress={choose} />
      </Screen>
    );
  }

  const ready = made?.key === key, broke = failed === key;
  const hint = ready ? tip(made!.chart) : null;
  const s = pattern ? size(pattern) : null;
  const room = canKeepMore(d, pro);
  const fit = (w: number, h: number) => Math.round(Math.min(win.width - 32, 600, (win.height * 0.5 * w) / h));
  const sw = stand ? fit(stand.width(), stand.height()) : 0, sh = stand ? Math.round((sw * stand.height()) / stand.width()) : 0;
  const keep = () => {
    if (!room) { router.push('/pro'); return; }
    if (pattern && attempt(() => addPattern({ ...pattern, name: tidyName(name) || pattern.name }), "Couldn't keep the pattern")) {
      // Not when the background they asked to leave out is still in it: that is no success to be asked about.
      if (made?.missed) noteTrouble(); else noteKept(id);
      setKept(true); mayLeave();
      router.replace({ pathname: '/pattern/[id]', params: { id } });
    }
  };
  return (
    <Screen key="chart" edges={['left', 'right', 'bottom']} footer={<Button label="Keep this pattern" big disabled={!ready || settled !== foot} onPress={keep} />}>
      {pattern && !early ? (
        <View style={{ opacity: ready ? 1 : 0.4 }}>
          <Finished pattern={pattern} width={fit(pattern.w, pattern.h)} label="How the finished piece will look" />
        </View>
      ) : stand ? (
        <View accessible accessibilityRole="image" accessibilityLabel="Your photo in squares, one for each stitch" testID="squares" style={{ width: sw, height: sh, alignSelf: 'center', opacity: broke ? 0.4 : 0.75 }}>
          <Canvas style={{ width: sw, height: sh }}>
            <Image image={stand} x={0} y={0} width={sw} height={sh} fit="fill" sampling={{ filter: FilterMode.Nearest, mipmap: MipmapMode.None }} />
          </Canvas>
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
      {room ? null : <Muted>You already have your free pattern. Pro keeps as many as you like.</Muted>}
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
      <Button label="Back to the photo" kind="quiet" onPress={toPhoto} />
    </Screen>
  );
}
