// Apple's own "enjoying Stitchgrain?" rating prompt, asked only once the app has proved itself: back on the list
// after the first pattern is kept, then at the hundredth and the two thousandth stitch marked. Never on first launch,
// never after an error, never in Stitchgrain's own words. iOS shows it at most 3 times a year and may show nothing.
// Why the first one is so early (43fx): most people must buy thread before they can stitch, so the hundredth stitch
// alone would miss many of them in their first week, while anyone who keeps a chart has had what the app is for.
import { AppState } from 'react-native';
import * as StoreReview from 'expo-store-review';

export const ASK_AT = [100, 2000];

/** True when going from `before` to `after` stitches marked crosses one of the milestones. */
export const crossesMilestone = (before: number, after: number) => ASK_AT.some(n => before < n && after >= n);

export const maybeAskForRating = (before: number, after: () => number) => ask(() => crossesMilestone(before, after()));

let kept = false;
export function noteFirstKept() { kept = true; }
export async function askAfterKeeping(here: () => boolean): Promise<void> {
  if (kept) await ask(() => kept && here(), () => { kept = false; }); // left too soon: asked at the next visit to the list
}

async function ask(still: () => boolean, asking?: () => void): Promise<void> {
  if (!still()) return;
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    if (!still()) return; // taken back, or the page was left, while we asked
    if (AppState.currentState !== 'active') return; // the person left while we asked; never prompt in the background
    asking?.();
    await StoreReview.requestReview();
  } catch {
    // A rating prompt is never worth an error message.
  }
}
