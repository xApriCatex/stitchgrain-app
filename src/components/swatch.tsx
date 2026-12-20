// A thread's colour with its chart symbol on it, as on the chart.
import { Image } from 'react-native';

import { swatch64 } from '@/lib/picture64';

export function Swatch({ code, place, size }: { code: string; place?: number; size: number }) {
  return <Image source={{ uri: swatch64(code, place) }} accessible={false} style={{ width: size, height: size, borderWidth: 1, borderColor: 'rgba(20,22,28,0.35)' }} />;
}
