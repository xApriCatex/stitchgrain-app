// Shared building blocks. Text grows with the phone's text size (Dynamic Type); buttons grow with it.
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  FlatList, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, type TextInputProps, type TextProps, useWindowDimensions, View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Watch } from '@/components/rating';
import { say } from '@/lib/words';
import { F, S, themed, useC } from '@/theme';

/** True at the phone's accessibility text sizes (1 is the default; the largest is past 3). Side-by-side layouts stack when true. */
export function useBigText() {
  const { fontScale } = useWindowDimensions();
  // The browser preview has no text-size setting; the big-text check sets this key to see these layouts.
  if (Platform.OS === 'web') { try { if (localStorage.getItem('stitchgrain.bigtext') === '1') return true; } catch {} }
  return fontScale >= 1.35;
}

/** A clock that only goes forward (the phone's own can be set back), redrawn every `ms`. Screens must not read a clock while drawing. */
export function useClock(ms: number): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Headings stop growing at this multiple so a word still fits on a line; body text and buttons grow fully. */
export const HEADING_MAX = 1.6;

export function Screen({ children, edges = ['top', 'left', 'right'], footer, held }: {
  /** Stays put above the scrolling part, for something moved by dragging it. */ held?: ReactNode; /** Always in view below it: the page's one main action. */ children: ReactNode; edges?: ('top' | 'left' | 'right' | 'bottom')[]; footer?: ReactNode;
}) {
  const st = useSt();
  return (
    <SafeAreaView style={st.screen} edges={edges}>
      {held}
      {/* The keyboard covers the footer, and the field being typed in moves above it. Dragging the page puts the keyboard away, so the
          footer's button is never out of reach (Plainbill's bar works the same way). */}
      <ScrollView contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardDismissMode={footer ? 'on-drag' : 'none'} contentContainerStyle={[st.scroll, footer ? { paddingBottom: 24 } : null]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      {footer ? <View style={st.foot}><View style={st.footIn}>{footer}</View></View> : null}
    </SafeAreaView>
  );
}

/** A page that is one long list: only the rows near the screen are drawn. */
export function ListScreen<T>({ data, keyOf, row, head, foot, watch }: { /** For the rating question: never under a finger. */ watch?: Watch; data: T[]; keyOf: (t: T) => string; row: (t: T) => ReactElement; head: ReactElement; foot: ReactElement }) {
  const st = useSt();
  return (
    <SafeAreaView style={st.screen} edges={['top', 'left', 'right']} {...watch?.page}>
      <FlatList onScroll={watch?.moved} scrollEventThrottle={200} data={data} keyExtractor={keyOf} renderItem={({ item }) => row(item)} ListHeaderComponent={head} ListFooterComponent={foot}
        initialNumToRender={2} maxToRenderPerBatch={2} windowSize={5} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={st.scroll} />
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const st = useSt();
  return <Text style={st.title} accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX}>{say(children)}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  const st = useSt();
  return <Text style={st.h2} accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX}>{say(children)}</Text>;
}

export function Body({ style, children, ...p }: TextProps) {
  const st = useSt();
  return <Text {...p} style={[st.body, style]}>{say(children)}</Text>;
}

export function Muted({ style, children, ...p }: TextProps) {
  const st = useSt();
  return <Text {...p} style={[st.muted, style]}>{say(children)}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const st = useSt();
  return <View style={[st.card, style]}>{children}</View>;
}

type BtnProps = { /** May be pressed again at once (Undo). */ quick?: boolean; label: string; onPress: () => void; kind?: 'primary' | 'quiet' | 'danger'; big?: boolean; hint?: string; disabled?: boolean };

/** One action per tap burst: a double tap must not save twice or open a page twice. A double tap is under ~350 ms. */
export function useTap(act: () => void, quick = false): () => void {
  const last = useRef(-Infinity);
  return () => {
    const now = performance.now();
    if (!quick && now - last.current < 450) return;
    last.current = now;
    act();
  };
}

export function Button({ label: british, onPress, kind = 'primary', big, hint, disabled, quick }: BtnProps) {
  const label = say(british);
  const st = useSt();
  const c = useC();
  const tap = useTap(() => { if (!disabled) onPress(); }, quick);
  return (
    <Pressable
      onPress={tap}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={say(hint)}
      accessibilityState={{ disabled: !!disabled }} aria-disabled={!!disabled}
      disabled={!!disabled} // the web build ignores accessibilityState: aria-disabled is what it reads
      style={({ pressed }) => [st.btn, big && st.btnBig, kind === 'primary' ? st.btnPrimary : st.btnQuiet, disabled ? { opacity: 0.45 } : pressed && (kind === 'primary' ? { transform: [{ scale: 0.97 }] } : { opacity: 0.75 })]}>
      <Text style={[st.btnText, big && st.btnTextBig, kind !== 'primary' && { color: kind === 'danger' ? c.danger : c.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A choice that can be on or off. */
export function Chip({ label, on, onPress, hint }: { label: string; on: boolean; onPress: () => void; hint?: string }) {
  const st = useSt();
  return (
    <Pressable
      onPress={() => { onPress(); }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }} aria-checked={on}
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [st.chip, on && st.chipOn, pressed && { opacity: 0.75 }]}>
      <Text style={[st.chipText, on && st.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  const st = useSt();
  return <View style={st.chips}>{children}</View>;
}

/** Two or three choices side by side . Stacks at large text sizes. */
export function Segmented<T extends string>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const st = useSt();
  const big = useBigText();
  return (
    <View style={[st.seg, big && { flexDirection: 'column' }]} accessibilityRole="radiogroup">
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: v === value }} aria-checked={v === value}
          accessibilityLabel={label} style={[st.segItem, v === value && st.segOn]}>
          <Text style={[st.segText, v === value && st.segTextOn]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A tappable settings-style row with an optional value on the right. */
export function Row({ label, value, onPress, danger, hint }: { label: string; value?: string; onPress: () => void; danger?: boolean; hint?: string }) {
  const st = useSt();
  const c = useC();
  const tap = useTap(onPress);
  return (
    <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} accessibilityHint={hint}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: c.cardHigh }]}>
      <Text style={[st.rowText, danger && { color: c.danger }]}>{label}</Text>
      <Text style={st.rowValue}>{value ?? '›'}</Text>
    </Pressable>
  );
}

export function SwitchRow({ label, hint, value, onChange, testID }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  const st = useSt();
  const c = useC();
  return (
    <View style={st.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.rowText}>{label}</Text>
        {hint ? <Muted>{hint}</Muted> : null}
      </View>
      <Switch value={value} onValueChange={v => onChange(v)} trackColor={{ true: c.accent, false: c.line }} accessibilityLabel={label} testID={testID} />
    </View>
  );
}

export function Field(p: TextInputProps) {
  const st = useSt();
  const c = useC();
  return <TextInput placeholderTextColor={c.faint} keyboardAppearance={c.scheme} {...p} style={[st.field, p.multiline && { minHeight: 88, textAlignVertical: 'top' }, p.style]} />;
}

/** Two buttons side by side, or one above the other at large text. */
export function Pair({ children }: { children: [ReactNode, ReactNode] }) {
  const big = useBigText();
  return <View style={{ flexDirection: big ? 'column' : 'row', gap: 10 }}>{children.map((b, i) => <View key={i} style={big ? null : { flex: 1 }}>{b}</View>)}</View>;
}

export function Group({ children }: { children: ReactNode }) {
  const st = useSt();
  return <View style={st.group}>{children}</View>;
}

export const useSt = themed(c => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  scroll: { padding: S.m, paddingBottom: 140, gap: S.m, maxWidth: 640, width: '100%', alignSelf: 'center' },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingHorizontal: S.m, paddingVertical: 10 },
  footIn: { maxWidth: 640 - 2 * S.m, width: '100%', alignSelf: 'center' },
  title: { fontFamily: F.serif, fontSize: 32, lineHeight: 40, fontWeight: '600', color: c.text, marginTop: S.s },
  h2: { fontFamily: F.serif, fontSize: 21, lineHeight: 27, fontWeight: '600', color: c.text, marginTop: S.s },
  body: { fontFamily: F.sans, fontSize: 17, lineHeight: 24, color: c.text },
  muted: { fontFamily: F.sans, fontSize: 15, lineHeight: 21, color: c.muted },
  card: { backgroundColor: c.card, borderRadius: 16, padding: S.m, gap: S.s, borderWidth: 1, borderColor: c.line },
  btn: { minHeight: 50, borderRadius: 14, paddingHorizontal: S.m, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  btnBig: { minHeight: 60, borderRadius: 16 },
  btnPrimary: { backgroundColor: c.accent, borderColor: c.accent },
  btnQuiet: { backgroundColor: 'transparent', borderColor: c.line },
  btnText: { fontFamily: F.sans, fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.accentText, textAlign: 'center', fontVariant: ['tabular-nums'] },
  btnTextBig: { fontSize: 19, lineHeight: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, justifyContent: 'center' },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontFamily: F.sans, fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.text },
  chipTextOn: { color: c.accentText },
  seg: { flexDirection: 'row', backgroundColor: c.cardHigh, borderRadius: 12, padding: 3, gap: 3 },
  segItem: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  segOn: { backgroundColor: c.card, borderWidth: 1, borderColor: c.line },
  segText: { fontFamily: F.sans, fontSize: 16, lineHeight: 21, fontWeight: '600', color: c.muted, textAlign: 'center' },
  segTextOn: { color: c.text },
  group: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: S.m,
    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  rowText: { fontFamily: F.sans, fontSize: 17, lineHeight: 23, color: c.text, flexShrink: 1 },
  rowValue: { fontFamily: F.sans, fontSize: 16, lineHeight: 21, color: c.muted, flexShrink: 1, textAlign: 'right' },
  field: { fontFamily: F.sans, fontSize: 17, lineHeight: 22, color: c.text, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12 },
}));
