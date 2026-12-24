// First run: what it does, shown on a real chart half stitched. No account.
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { ChartStill } from '@/components/chart-view';
import { Body, Button, Muted, Screen, Title } from '@/components/ui';
import { SAMPLE, SAMPLE_DONE } from '@/lib/sample';
import { setSetting } from '@/lib/store';

export default function Welcome() {
  const { width, height } = useWindowDimensions();
  const go = () => { if (attempt(() => setSetting('onboarded', true))) { router.replace('/'); router.push({ pathname: '/new', params: { pick: '1' } }); } };
  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <ChartStill pattern={SAMPLE} done={SAMPLE_DONE} width={Math.round(Math.min(width - 32, height * (height < 720 ? 0.42 : 0.5), 460))} label="A photo of a cat as a cross-stitch chart, half of it stitched" />
      <Title>Stitch your own photo.</Title>
      <Body>Choose a clear, bright photo: a pet, a face close up, a house. Stitchgrain picks the DMC threads, draws the chart and works out what to buy.</Body>
      <Body>Mark stitches as you go, and the picture fills in with colour.</Body>
      <View style={{ gap: 10 }}><Button label="Choose a photo" big onPress={go} /></View>
      <Muted>Keep one pattern at a time for free. One payment keeps as many as you like and prints them. No account, no adverts.</Muted>
    </Screen>
  );
}
