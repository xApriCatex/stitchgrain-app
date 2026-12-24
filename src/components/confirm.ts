import { Alert } from 'react-native';

import { noteTrouble } from '@/lib/rate';
import { say } from '@/lib/words';

/** Asks before something that can't be undone. Resolves true if the user agrees. */
export function confirm(title: string, message: string, ok: string): Promise<boolean> {
  return new Promise(resolve =>
    Alert.alert(say(title), say(message), [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: ok, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

export function notify(title: string, message: string) {
  noteTrouble(); // nearly always that something failed: nobody is asked for a rating right after it
  Alert.alert(say(title), say(message));
}
