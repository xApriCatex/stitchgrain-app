// Threads: what to buy, swapping one for another, the fabric, printing, renaming and deleting.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { confirm, notify } from '@/components/confirm';
import { Gone } from '@/components/gone';
import { Swatch } from '@/components/swatch';
import { Body, Button, Chip, Chips, Field, Group, H2, Muted, Screen, useBigText } from '@/components/ui';
import { apart, toLab } from '@/lib/chart';
import { DMC } from '@/lib/dmc';
import { COUNTS, type Pattern, size, skeins, tally, THREAD, tidyName } from '@/lib/model';
import { sharePdf } from '@/lib/print';
import { usePro } from '@/lib/pro';
import { getData, removePattern, rename, setCount, setFlash, swapThread, useData, useEra } from '@/lib/store';
import { F, NUM, S, themed, useC } from '@/theme';
import { errorWords } from '@/lib/error-words';

export default function Threads() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useData(), era = useEra();
  const p = typeof id === 'string' && Object.hasOwn(d.patterns, id) ? d.patterns[id] : null;
  if (!p) return <Gone />;
  return <List key={`${p.id}:${era}`} p={p} done={d.done[p.id]} />;
}

const LABS = toLab(DMC.flatMap((t) => [1, 3, 5].map((i) => parseInt(t.hex.slice(i, i + 2), 16))));
/** The threads closest in colour, nearest first. */
function near(code: string) {
  const at = DMC.findIndex((t) => t.code === code) * 3;
  return DMC.map((t, i) => ({ t, d: apart(LABS[at], LABS[at + 1], LABS[at + 2], LABS[i * 3], LABS[i * 3 + 1], LABS[i * 3 + 2]) }))
    .filter((x) => x.t.code !== code).sort((a, b) => a.d - b.d).map((x) => x.t);
}

function List({ p, done }: { p: Pattern; done: string }) {
  const { pro } = usePro();
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState(p.name);
  const [busy, setBusy] = useState(false);
  const job = useRef(0); // only the newest PDF may free the button
  const here = useRef(true); // false once this page has been left: a PDF finished after that is not put in front of anything
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const list = useMemo(() => tally(p, done), [p, done]);
  const s = size(p), all = list.reduce((a, t) => a + skeins(t.total, p.count), 0);

  const print = async () => {
    if (!pro) { router.push('/pro'); return; }
    const mine = ++job.current;
    const free = () => { if (mine === job.current) setBusy(false); };
    setBusy(true);
    // The chart on paper must be the chart in the app: one changed or deleted meanwhile is not handed over. The button works
    // again as soon as the share sheet is up, so a sheet that never answers cannot lock it.
    try { await sharePdf(p, () => here.current && getData().patterns[p.id] === p, free); } catch (e) { if (here.current) notify("Couldn't make the PDF", errorWords(e)); }
    free();
  };
  const remove = async () => {
    if (!(await confirm(`Delete ${p.name}?`, 'The chart and every stitch you have marked go with it. This cannot be undone.', 'Delete'))) return;
    if (attempt(() => removePattern(p.id), "Couldn't delete")) { setFlash(`Deleted ${p.name}.`); router.dismissTo('/'); }
  };

  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <Body>{`${list.length} DMC threads, about ${all} skeins.`}</Body>
      <Muted>Skeins are for whole stitches with two strands, with about a third spare. Screens show thread colours only roughly: check them against a shade card or the thread itself before you buy.</Muted>
      <Group>
        {list.map((t) => (
          <ThreadRow key={t.place} code={t.code} place={t.place} total={t.total} left={t.total - t.done} buy={skeins(t.total, p.count)} open={open === t.place}
            onPress={() => setOpen(open === t.place ? null : t.place)}
            onSwap={async (code) => {
              const joins = list.some((x) => x.code === code);
              // Two threads made one cannot be told apart again.
              if (joins && !(await confirm(`Join ${t.code} with ${code}?`, `${code} is already in this pattern. Both will use the same thread and symbol from now on, and they cannot be separated again.`, 'Join'))) return;
              if (attempt(() => swapThread(p.id, t.place, code), "Couldn't swap")) { setOpen(null); setFlash(joins ? `${t.code} joined with ${code}.` : `${t.code} swapped for ${code}.`); }
            }} inUse={list.map((x) => x.code)} />
        ))}
      </Group>

      <H2>Fabric</H2>
      <Chips>{COUNTS.map((n) => <Chip key={n} label={`${n} count`} on={p.count === n} onPress={() => { if (n !== p.count && attempt(() => setCount(p.id, n))) setFlash(`Fabric saved: ${n} count.`); }} />)}</Chips>
      <Muted>{`Finished size about ${s.wide.toFixed(1)} by ${s.high.toFixed(1)} inches (${(s.wide * 2.54).toFixed(0)} by ${(s.high * 2.54).toFixed(0)} cm). Leave about 3 inches of fabric on every side.`}</Muted>

      <H2>Print</H2>
      <Button label={busy ? 'Making the PDF…' : 'Save or print the PDF'} disabled={busy} onPress={() => { void print(); }} />
      <Muted>{pro ? 'The whole chart with symbols, over as many pages as it needs, and the thread list.' : 'Part of Stitchgrain Pro. Stitching from the screen stays free.'}</Muted>

      <H2>Name</H2>
      <Field value={name} onChangeText={setName} placeholder="Give the pattern a name" maxLength={60} accessibilityLabel="Name of the pattern" returnKeyType="done"
        onEndEditing={() => { 
          const tidy = tidyName(name);
          if (!attempt(() => rename(p.id, name), "Couldn't rename")) { setName(p.name); return; }
          setName(tidy); // as it was saved
          if (tidy !== p.name) setFlash(`Name saved: ${tidy}.`);
        }} />
      <Button label="Delete this pattern" kind="danger" onPress={() => { void remove(); }} />
    </Screen>
  );
}

function ThreadRow({ code, place, total, left, buy, open, onPress, onSwap, inUse }: {
  code: string; place: number; total: number; left: number; buy: number; open: boolean; onPress: () => void; onSwap: (code: string) => void; inUse: string[];
}) {
  const st = useSt();
  const c = useC();
  const big = useBigText(); // at the largest text the skeins go under the name, not beside it
  const [find, setFind] = useState('');
  const t = THREAD.get(code)!;
  const q = find.trim().toLowerCase();
  const choices = useMemo(() => (open ? (q ? DMC.filter((x) => x.code !== code && (x.code.toLowerCase().startsWith(q) || x.name.toLowerCase().includes(q))) : near(code)).slice(0, 8) : []), [open, q, code]);
  return (
    <View style={st.line}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} accessibilityHint="Opens other threads to use instead"
        accessibilityLabel={`DMC ${code}, ${t.name}, ${total} stitches, ${buy} ${buy === 1 ? 'skein' : 'skeins'}`} style={({ pressed }) => [st.row, pressed && { backgroundColor: c.cardHigh }]}>
        <Swatch code={code} place={place} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={st.name}>{code} {t.name}</Text>
          <Text style={st.sub}>{`${total.toLocaleString()} stitches${left === total ? '' : left ? `, ${left.toLocaleString()} left` : ', done'}`}</Text>
          {big ? <Text style={st.buy}>{buy} {buy === 1 ? 'skein' : 'skeins'}</Text> : null}
        </View>
        {big ? null : <Text style={st.buy}>{buy} {buy === 1 ? 'skein' : 'skeins'}</Text>}
      </Pressable>
      {open ? (
        <View style={{ padding: S.m, paddingTop: 0, gap: 8 }}>
          <Muted>Use another thread instead. These are the closest.</Muted>
          <Field value={find} onChangeText={setFind} placeholder="Find by number or name" accessibilityLabel="Find a thread by number or name" autoCorrect={false} />
          {choices.map((x) => (
            <Pressable key={x.code} onPress={() => onSwap(x.code)} accessibilityRole="button" accessibilityLabel={`Use DMC ${x.code}, ${x.name}`} style={({ pressed }) => [st.choice, pressed && { opacity: 0.7 }]}>
              <Swatch code={x.code} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={st.name}>{x.code} {x.name}</Text>
                {inUse.includes(x.code) ? <Text style={st.sub}>In this pattern</Text> : null}
              </View>
            </Pressable>
          ))}
          {choices.length ? null : <Muted>No DMC thread matches that.</Muted>}
        </View>
      ) : null}
    </View>
  );
}

const useSt = themed((c) => StyleSheet.create({
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: S.m, paddingVertical: 8 },
  choice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: F.sans, fontSize: 16, lineHeight: 21, fontWeight: '600', color: c.text },
  sub: { fontFamily: F.sans, fontSize: 14, lineHeight: 19, color: c.muted, ...NUM },
  buy: { fontFamily: F.sans, fontSize: 15, lineHeight: 20, color: c.text, ...NUM },
}));
