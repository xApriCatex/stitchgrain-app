// Apple's own "enjoying Stitchgrain?" rating prompt, asked only once the app has proved itself: when someone has just kept a
// chart made from their photo, and again when two thousand stitches of one are done. Never on opening the app, never while a
// finger is on the screen, never when the background they asked to leave out is still in the chart, never after something went
// wrong, never in Stitchgrain's own words. iOS itself shows it at most 3 times a year and may show nothing.
// Why keeping a chart is the first success (43fx): most people must buy thread before they can stitch, so stitches marked would
// come weeks later, while anyone who keeps a chart has had what the app is for. Whoever is missed then is asked at their next
// chart or their next hundred stitches.
//
// The moment passes. It is held in memory only, and is gone once the app is left, once another pattern is opened, two minutes
// after it was earned, when anything goes wrong, and when it has been used. The next success earns a new one. So it can never
// come up hours later, in the middle of something else, or over a pattern it was not earned with.
import { AppState } from 'react-native';
import * as StoreReview from 'expo-store-review';

import { type Data, tally } from './model';

/** Stitches marked that count as a success of their own: every further hundred. */
export const EVERY = 100;
/** Stitches of one pattern done at the second ask. */
export const MANY = 2000;
/** How long after a success it is still the same moment. */
export const MOMENT_MS = 120_000;

export type Asked = 0 | 1 | 2;
type Moment = { id: string; /** Stitches that must still be done for it to count. */ need: number; at: number };
let moment: Moment | null = null;
const earn = (id: string, need: number) => { moment = { id, need, at: performance.now() }; };
// This clock cannot be set back, but it can stand still while the phone sleeps. A phone cannot sleep without the app being left,
// and that ends the moment by itself (noteLeft).
const over = (m: Moment) => performance.now() - m.at > MOMENT_MS;

const count = (d: Data, id: string) => (Object.hasOwn(d.patterns, id) ? tally(d.patterns[id], d.done[id]).reduce((n, t) => n + t.done, 0) : -1);

/** How many asks are used up. Up to 1.0.1 nothing was stored about asking, and the prompt came at 100 and at 2000 stitches. */
function used(d: Data): Asked {
  if (d.settings.rateAsked !== undefined) return d.settings.rateAsked;
  const most = Math.max(0, ...Object.keys(d.patterns).map((id) => count(d, id)));
  return most >= MANY ? 2 : most >= EVERY ? 1 : 0;
}

/** Call as the app opens: what an older version used up is written down before the stitches it is worked out from move on. */
export function writeDownAsks(d: Data, save: (n: Asked) => boolean): void {
  if (d.settings.rateAsked === undefined) save(used(d)); // a full phone: tried again at the next opening
}

/** Call when a pattern has been kept, saved, and is what the person asked for. */
export const noteKept = (id: string) => earn(id, 0);

/** Call when a stroke that marked stitches has ended and is saved, with the pattern's stitches done before it. */
export function noteMarked(d: Data, id: string, before: number): void {
  const now = count(d, id), hundreds = Math.floor(now / EVERY);
  if (hundreds > Math.floor(before / EVERY)) earn(id, now >= MANY ? MANY : hundreds * EVERY);
}

/** Call when something went wrong or was refused: nothing is asked until the next success. */
export const noteTrouble = () => { moment = null; };
/** Call when the app has left the screen, or has come back to it: whoever was about to be asked had gone. */
export const noteLeft = noteTrouble;
/** Call when a pattern's own page opens: a success with any other pattern is over. */
export const noteOpened = (id: string) => { if (moment && moment.id !== id) moment = null; };

/** Which ask is due now; 0 for none. The pattern must still be there, with its stitches still marked. */
function due(d: Data): Asked {
  const m = moment;
  if (!m) return 0;
  if (over(m)) { moment = null; return 0; }
  const done = count(d, m.id);
  if (done < m.need) return 0; // deleted (-1) or taken back
  const n: Asked = done >= MANY ? 2 : 1;
  if (n > used(d)) return n;
  moment = null; // asked for a success like this one before
  return 0;
}

let asking = false;
/**
 * Call when nobody is touching a page where a pause is natural. Everything is checked again on fresh data right before
 * asking (41r). `mark` stores how many asks are used and returns false if the phone refused it: then nothing is asked, and
 * nothing is remembered as asked either.
 */
export async function askNow(get: () => Data, mark: (n: Asked) => boolean, still: () => boolean): Promise<void> {
  if (asking || !moment || !still() || !due(get())) return;
  asking = true;
  let before: Asked | null = null;
  try {
    if (!(await StoreReview.isAvailableAsync())) { moment = null; return; }
    const d = get(), n = due(d);
    if (!n || !still() || AppState.currentState !== 'active') return; // rule 43l: never in the background
    moment = null; // one moment, one ask, whatever comes of it
    if (!mark(n)) return;
    before = used(d);
    await StoreReview.requestReview();
  } catch {
    // A rating prompt is never worth an error message. One the phone could not put up was not asked.
    if (before !== null) mark(before);
  } finally { asking = false; }
}
