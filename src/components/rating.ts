// When Apple's rating question may come up: on a page where a pause is natural, once nobody has touched it for a moment.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState, type GestureResponderEvent, type ViewProps } from 'react-native';

import { askNow, type Asked, noteLeft, noteOpened, writeDownAsks } from '@/lib/rate';
import { getData, setSetting, unreadable, useNotices } from '@/lib/store';

/** Stores how many asks are used. Silent: a rating is never worth an error message. */
const mark = (n: Asked) => { try { setSetting('rateAsked', n); return true; } catch { return false; } };

/** For the root layout. Leaving the app, even for the lock screen, ends the moment; opening it only writes down what an older version had used up. */
export function useRatingUpkeep() {
  useEffect(() => {
    if (!unreadable()) writeDownAsks(getData(), mark);
    const s = AppState.addEventListener('change', noteLeft); // going or coming back, whichever is heard first
    return () => s.remove();
  }, []);
}

/** What a page the question may come up on tells about the hands on it. */
export type Watch = {
  /** For the page's outermost view: a finger counts from landing until it lifts or the phone takes it over, moving or not. */
  page: Pick<ViewProps, 'onTouchStart' | 'onTouchEnd' | 'onTouchCancel'>;
  /** 1 when a drag, a pinch or a stroke on the chart begins, -1 when it is over. Once one is under way the page no longer hears of that finger. */
  hand: (n: 1 | -1) => void;
  /** The page moves, by a finger or still rolling on. */
  moved: () => void;
};

/**
 * For a page the question may come up on, once it has been left alone for `quiet` milliseconds. `pattern` is the one the page is
 * about: opening it ends the moment of any other.
 */
export function useRatingMoment(quiet: number, pattern?: string): Watch {
  const { readFailed, problem } = useNotices();
  const wrong = useRef(false), fingers = useRef(0), hands = useRef(0), since = useRef(0);
  useEffect(() => { wrong.current = readFailed || problem > 0; }, [readFailed, problem]);
  useFocusEffect(useCallback(() => {
    if (pattern) noteOpened(pattern);
    let here = true;
    hands.current = 0; since.current = performance.now(); // not the fingers: one can land while the page is still sliding back in
    const still = () => here && !wrong.current && !fingers.current && !hands.current && performance.now() - since.current >= quiet;
    const t = setInterval(() => { void askNow(getData, mark, still); }, 500);
    return () => { here = false; clearInterval(t); };
  }, [quiet, pattern]));
  return useMemo(() => {
    const moved = () => { since.current = performance.now(); };
    // Every touch says how many fingers are on the screen now, so one that was missed is put right by the next.
    const touch = (e: GestureResponderEvent) => { fingers.current = e.nativeEvent.touches.length; moved(); };
    return { page: { onTouchStart: touch, onTouchEnd: touch, onTouchCancel: touch }, hand: (n) => { hands.current = Math.max(0, hands.current + n); moved(); }, moved };
  }, []);
}
