import { Platform, useColorScheme } from 'react-native';

// Blue evenweave: a cool cloth behind the white chart paper, with cerise thread for what can be pressed.
export const LIGHT = {
  bg: '#dfe4ee', card: '#f3f5fa', cardHigh: '#ccd4e3', line: '#b3bdd0', text: '#171b29', muted: '#434b60', faint: '#525b71',
  accent: '#971f57', accentText: '#fff5f9', link: '#971f57', danger: '#971f57', scheme: 'light' as 'light' | 'dark',
};

export type Palette = typeof LIGHT;

export const DARK: Palette = {
  bg: '#11141d', card: '#1b202c', cardHigh: '#283040', line: '#364056', text: '#e9ecf4', muted: '#abb3c5', faint: '#969fb3',
  accent: '#f19abf', accentText: '#33071b', link: '#f19abf', danger: '#f19abf', scheme: 'dark',
};

/** The browser preview can be forced to one look for screenshots (tools set stitchgrain.scheme). */
function forced(): 'light' | 'dark' | null {
  if (Platform.OS !== 'web') return null;
  try { const v = localStorage.getItem('stitchgrain.scheme'); return v === 'light' || v === 'dark' ? v : null; } catch { return null; }
}

export function useC(): Palette {
  const s = useColorScheme();
  return (forced() ?? s) === 'dark' ? DARK : LIGHT;
}

/** Styles that follow the palette: const useSt = themed(c => StyleSheet.create({...})); then const st = useSt(); */
export function themed<T>(make: (c: Palette) => T): () => T {
  const cache = new Map<Palette, T>();
  return () => {
    const c = useC();
    if (!cache.has(c)) cache.set(c, make(c));
    return cache.get(c)!;
  };
}

export const F = {
  /** Headings. */
  serif: Platform.select({ ios: 'ui-rounded', web: 'ui-rounded, "Segoe UI", Roboto, Arial, sans-serif', default: 'normal' }),
  sans: Platform.select({ ios: 'system-ui', web: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', default: 'normal' }),
};

/** Fixed-width digits so counts line up. */
export const NUM = { fontVariant: ['tabular-nums' as const] };

export const S = { xs: 4, s: 8, m: 16, l: 24, xl: 32 };
