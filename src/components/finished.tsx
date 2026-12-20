// The finished piece, small: cards and the setup page.
import { Image } from 'react-native';

import type { Pattern } from '@/lib/model';
import { picture64 } from '@/lib/picture64';

export function Finished({ pattern, width, label }: { pattern: Pattern; width: number; label: string }) {
  return (
    <Image source={{ uri: picture64(pattern) }} accessible accessibilityRole="image" accessibilityLabel={label} alt={label}
      style={{ width, height: Math.round((width * pattern.h) / pattern.w), alignSelf: 'center' }} />
  );
}
