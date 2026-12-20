// My patterns: what is being stitched, and how far along it is.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { Finished } from '@/components/finished';
import { Body, Button, Card, H2, Muted, Screen, Title, useTap } from '@/components/ui';
import { type Pattern, tally } from '@/lib/model';
import { usePro } from '@/lib/pro';
import { askAfterKeeping } from '@/lib/rate';
import { CANT_OPEN, canKeepMore, listed, retryRead, unreadable, useData } from '@/lib/store';

export default function Home() {
  const d = useData();
  const { pro } = usePro();
  // Back on the list after keeping the first pattern: a moment for the page to settle, then Apple's own rating question.
  useFocusEffect(useCallback(() => {
    let here = true;
    const t = setTimeout(() => { void askAfterKeeping(() => here); }, 800);
    return () => { here = false; clearTimeout(t); };
  }, []));
  if (unreadable()) return <Screen><Title>Couldn&apos;t open your patterns</Title><Body>{CANT_OPEN}</Body><Button label="Try again" big onPress={() => { retryRead(); }} /></Screen>;
  if (!d.settings.onboarded) return <Redirect href="/welcome" />;
  const all = listed(d);
  const make = () => router.push('/new');
  return (
    <Screen>
      <Title>{all.length ? 'Your patterns' : 'No patterns yet'}</Title>
      {all.length ? null : <Body>Choose a photo and Stitchgrain turns it into a cross-stitch chart, with the threads to buy.</Body>}
      {all.map((p) => <PatternCard key={p.id} p={p} done={d.done[p.id]} />)}
      <Button label={all.length ? 'New pattern' : 'Choose a photo'} big={!all.length} kind={all.length ? 'quiet' : 'primary'} onPress={make} />
      {all.length && !canKeepMore(d, pro) ? <Muted>One pattern at a time is free. Stitchgrain Pro keeps as many as you like.</Muted> : null}
      <Button label="Settings" kind="quiet" onPress={() => router.push('/settings')} />
    </Screen>
  );
}

function PatternCard({ p, done }: { p: Pattern; done: string }) {
  const win = useWindowDimensions();
  const open = useTap(() => router.push({ pathname: '/pattern/[id]', params: { id: p.id } }));
  const [total, made] = useMemo(() => tally(p, done).reduce(([a, b], t) => [a + t.total, b + t.done], [0, 0]), [p, done]);
  const left = total - made;
  const how = !left ? 'Finished' : made ? `${left.toLocaleString()} stitches left` : `${total.toLocaleString()} stitches, not started`;
  const width = Math.round(Math.min(win.width - 66, 420, (win.height * 0.4 * p.w) / p.h));
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${p.name}. ${how}`} accessibilityHint="Opens the chart">
      <Card>
        <Finished pattern={p} width={width} label={`${p.name}, as it will look finished`} />
        <H2>{p.name}</H2>
        <View><Muted>{how}</Muted></View>
      </Card>
    </Pressable>
  );
}
