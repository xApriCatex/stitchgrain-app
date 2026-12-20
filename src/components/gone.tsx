// Shown where a pattern should be and is not: deleted, or the saved patterns could not be opened at all.
import { router } from 'expo-router';

import { Body, Button, Screen } from '@/components/ui';
import { CANT_OPEN, GONE, retryRead, useNotices } from '@/lib/store';

export function Gone() {
  const { readFailed } = useNotices();
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      {readFailed ? <><Body>{CANT_OPEN}</Body><Button label="Try again" onPress={() => { retryRead(); }} /></>
        : <><Body>{GONE}</Body><Button label="Your patterns" onPress={() => router.dismissTo('/')} /></>}
    </Screen>
  );
}
