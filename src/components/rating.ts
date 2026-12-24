// When Apple's rating question may come up: on a page where a pause is natural, once nobody has touched it for a moment.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { askNow, type Asked, noteLeft, writeDownAsks } from '@/lib/rate';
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

/**
 * For a page the question may come up on, once it has been left alone for `quiet` milliseconds. Returns what the page calls
 * with each touch: 1 for a finger landing, -1 for one lifting, 0 for a touch that is over.
 */
export function useRatingMoment(quiet: number): (hand: 1 | -1 | 0) => void {
  const { readFailed, problem } = useNotices();
  const wrong = useRef(false), hands = useRef(0), since = useRef(0);
  useEffect(() => { wrong.current = readFailed || problem > 0; }, [readFailed, problem]);
  useFocusEffect(useCallback(() => {
    let here = true;
    hands.current = 0; since.current = performance.now();
    const still = () => here && !wrong.current && !hands.current && performance.now() - since.current >= quiet;
    const t = setInterval(() => { void askNow(getData, mark, still); }, 500);
    return () => { here = false; clearInterval(t); };
  }, [quiet]));
  return useCallback((hand) => { hands.current = Math.max(0, hands.current + hand); since.current = performance.now(); }, []);
}
