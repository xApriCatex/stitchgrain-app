// The chart as a PDF through the phone's own printing, then the share sheet. Pro is asked again just before it opens.
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { AppState } from 'react-native';

import type { Pattern } from './model';
import { chartHtml } from './pdf';
import { picture64 } from './picture64';
import { isPro } from './pro';
import { limited } from './limited';
import { CHANGED, NEEDS_PRO } from './pro-common';
import { shareBytes } from './share';
import { dropTemp } from './temp';
import { AppError } from './error-words';

const PDF_MS = 90_000; // a large chart takes seconds; one that never ends counts as failed (43fc)
const SLOW = "The PDF couldn't be made this time. Nothing was changed. Try again.";

/** Letter paper where Letter is used, A4 everywhere else (points). */
function paper() {
  let region = '';
  try { region = new Intl.DateTimeFormat().resolvedOptions().locale.split('-').pop() ?? ''; } catch { /* A4 */ }
  return ['US', 'CA', 'MX', 'PH', 'CO', 'CL', 'VE'].includes(region) ? { width: 612, height: 792 } : { width: 595, height: 842 };
}

/** A name every computer accepts: Windows refuses files called Con, Nul and the like. */
export function fileName(name: string) {
  const n = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 50) || 'pattern';
  return `${/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? `${n} pattern` : n}.pdf`;
}

/** Resolves when the app is the one on screen: a share sheet opened behind another app is never seen. */
function inFront(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((go) => {
    const s = AppState.addEventListener('change', (v) => { if (v === 'active') { s.remove(); go(); } });
  });
}

/** `same` is asked once the PDF is ready: the pattern must still be the one it was made from. `opening`: the sheet goes up. */
export async function sharePdf(p: Pattern, same: () => boolean, opening?: () => void) {
  if (!isPro()) throw new AppError(NEEDS_PRO.pdf);
  const made = await limited(async (gaveUp) => {
    const r = await Print.printToFileAsync({ html: chartHtml(p, picture64(p)), ...paper(), margins: { top: 34, bottom: 34, left: 34, right: 34 } });
    if (gaveUp()) dropTemp(r.uri);
    return r;
  }, null, PDF_MS);
  if (!made) throw new AppError(SLOW);
  const f = new File(made.uri);
  try {
    const bytes = await limited(() => f.bytes(), null, 15_000);
    if (!bytes) throw new AppError(SLOW);
    if (!bytes.length) throw new AppError('The PDF came out empty. Try again.');
    await inFront();
    if (!isPro()) throw new AppError(NEEDS_PRO.pdf);
    if (!same()) throw new AppError(CHANGED);
    await shareBytes(bytes, fileName(p.name), 'application/pdf', 'com.adobe.pdf', opening);
  } finally { try { if (f.exists) f.delete(); } catch (e) { console.warn('pdf cleanup', e); } }
}
