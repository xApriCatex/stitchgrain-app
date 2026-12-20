// The chart, for stitching from: move around it, show one thread at a time, mark what is stitched.
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { attempt } from '@/components/attempt';
import { ChartView } from '@/components/chart-view';
import { Gone } from '@/components/gone';
import { Swatch } from '@/components/swatch';
import { Button, Muted, Pair, Segmented } from '@/components/ui';
import { isDone, type Pattern, tally, THREAD } from '@/lib/model';
import { maybeAskForRating } from '@/lib/rate';
import { getData, markStitches, useData, useEra } from '@/lib/store';
import { F, NUM, S, themed } from '@/theme';

export default function PatternScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData(), era = useEra();
  const p = typeof id === 'string' && Object.hasOwn(d.patterns, id) ? d.patterns[id] : null;
  if (!p) return <Gone />;
  return <Chart key={`${p.id}:${era}`} p={p} done={d.done[p.id]} />;
}

type Stroke = { cells: number[]; on: boolean };

function Chart({ p, done }: { p: Pattern; done: string }) {
  const st = useSt();
  const [mode, setMode] = useState<'move' | 'mark'>('move');
  const [focus, setFocus] = useState<number | null>(null);
  const [undo, setUndo] = useState<Stroke[]>([]);
  const stroke = useRef<Stroke | null>(null);
  const before = useRef(0);
  const waiting = useRef<number[]>([]);
  const failed = useRef(false); // a stroke that could not be saved says so once, and stops
  const redo = useRef<Stroke | null>(null); // the part of a failed stroke that was saved: drawn over again, it keeps its direction
  const here = useRef(true); // this page is the one on screen: the rating question is never asked over another
  useFocusEffect(useCallback(() => { here.current = true; return () => { here.current = false; }; }, []));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const list = useMemo(() => tally(p, done), [p, done]);
  const total = list.reduce((a, t) => a + t.total, 0), made = list.reduce((a, t) => a + t.done, 0);

  const shown = focus === null ? '' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[focus];
  /** Saves what has been touched since the last save. Reads the stored progress, never this drawing's copy of it: a quick
   *  second stroke can arrive before the screen has caught up. */
  const save = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    // Only the thread being shown is marked, so a stroke across the chart cannot touch the others.
    const mine = waiting.current.filter((i) => p.cells[i] !== '.' && (focus === null || p.cells[i] === shown));
    waiting.current = [];
    const now = getData().done[p.id];
    if (failed.current || !mine.length || now === undefined) return;
    if (!stroke.current) {
      // The first stitch touched decides: a stroke that starts on a marked stitch unmarks.
      const r = redo.current;
      stroke.current = { cells: [], on: r?.cells.includes(mine[0]) ? r.on : !isDone(now, mine[0]) };
      redo.current = null;
      before.current = tally(p, now).reduce((n, x) => n + x.done, 0);
    }
    const s = stroke.current, fresh = [...new Set(mine)].filter((i) => isDone(now, i) !== s.on);
    if (!fresh.length) return;
    if (attempt(() => markStitches(p.id, fresh, s.on), "Couldn't save")) s.cells.push(...fresh); else failed.current = true;
  };
  const onMark = (cells: number[], end: boolean) => {
    waiting.current.push(...cells);
    // Saved ten times a second while the finger moves, and at once when it lifts or another finger lands.
    if (!end) { timer.current ??= setTimeout(save, 100); return; }
    save();
    const s = stroke.current, broke = failed.current;
    stroke.current = null; failed.current = false;
    if (!s?.cells.length) return;
    if (broke) redo.current = s;
    setUndo((u) => [...u.slice(-19), s]);
    if (s.on && !broke) void maybeAskForRating(before.current, () => { const now = getData().done[p.id]; return now === undefined || !here.current ? 0 : tally(p, now).reduce((n, x) => n + x.done, 0); });
  };
  const back = () => {
    if (stroke.current || waiting.current.length) return; // a finger is still drawing: its stroke ends first
    const s = undo[undo.length - 1];
    if (s && attempt(() => markStitches(p.id, s.cells, !s.on), "Couldn't undo")) { redo.current = null; setUndo((u) => u.slice(0, -1)); }
  };

  return (
    <SafeAreaView style={st.page} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: p.name }} />
      <ChartView pattern={p} done={done} focus={focus} onMark={mode === 'mark' ? onMark : undefined}
        label={`${p.name}, ${made.toLocaleString()} of ${total.toLocaleString()} stitches done`} />
      {/* At the largest text sizes this part scrolls, so the chart always keeps near half the screen. */}
      <ScrollView style={st.under} contentContainerStyle={st.foot} alwaysBounceVertical={false}>
        <Muted style={{ textAlign: 'center' }}>{made === total ? 'Every stitch is done.'
          : mode === 'mark' ? 'Tap or draw to mark stitches. Saved as you go. Two fingers zoom.' : `${(total - made).toLocaleString()} stitches left. Pinch to zoom; symbols show close up.${made ? '' : ' Each stitch is pale until you mark it.'}`}</Muted>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.bleed} contentContainerStyle={st.strip} accessibilityRole="radiogroup">
          {list.map((t) => {
            const on = focus === t.place, left = t.total - t.done;
            return (
              <Pressable key={t.place} onPress={() => { save(); setFocus(on ? null : t.place); }} style={[st.thread, on && st.threadOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} aria-checked={on}
                accessibilityLabel={`DMC ${t.code}, ${THREAD.get(t.code)!.name}, ${left ? `${left} left` : 'done'}`} accessibilityHint={on ? 'Shows every thread again' : 'Shows only this thread'}>
                <Swatch code={t.code} place={t.place} size={30} />
                <View><Text style={st.code}>{t.code}</Text><Text style={st.left}>{left ? left.toLocaleString() : 'Done'}</Text></View>
              </Pressable>
            );
          })}
        </ScrollView>
        <Segmented options={[['move', 'Look around'], ['mark', 'Mark stitches']]} value={mode} onChange={setMode} />
        <Pair>
          <Button label="Undo" kind="quiet" quick disabled={!undo.length} onPress={back} hint="Takes back the last marks you made" />
          <Button label="Threads" kind="quiet" onPress={() => router.push({ pathname: '/threads/[id]', params: { id: p.id } })} hint="The shopping list, thread swaps and printing" />
        </Pair>
      </ScrollView>
    </SafeAreaView>
  );
}

const useSt = themed((c) => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.bg },
  under: { flexGrow: 0, flexShrink: 0, maxHeight: '52%' },
  foot: { padding: S.m, paddingTop: S.s, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' },
  bleed: { marginHorizontal: -S.m },
  strip: { gap: 8, paddingHorizontal: S.m },
  thread: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 8, borderRadius: 10, borderWidth: 2, borderColor: c.line, backgroundColor: c.card },
  threadOn: { borderColor: c.accent },
  code: { fontFamily: F.sans, fontSize: 15, lineHeight: 19, fontWeight: '600', color: c.text },
  left: { fontFamily: F.sans, fontSize: 13, lineHeight: 17, color: c.muted, ...NUM },
}));
