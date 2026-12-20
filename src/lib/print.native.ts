// The chart as a PDF through the phone's own printing, then the share sheet. Pro is asked again just before it opens.
import { File } from 'expo-file-system';
import * as Print from 'expo-print';

import type { Pattern } from './model';
import { chartHtml } from './pdf';
import { picture64 } from './picture64';
import { isPro } from './pro';
import { NEEDS_PRO } from './pro-common';
import { shareBytes } from './share';

/** Letter paper where Letter is used, A4 everywhere else (points). */
function paper() {
  let region = '';
  try { region = new Intl.DateTimeFormat().resolvedOptions().locale.split('-').pop() ?? ''; } catch { /* A4 */ }
  return ['US', 'CA', 'MX', 'PH', 'CO', 'CL', 'VE'].includes(region) ? { width: 612, height: 792 } : { width: 595, height: 842 };
}

export const fileName = (name: string) => `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 50) || 'pattern'}.pdf`;

export async function sharePdf(p: Pattern) {
  if (!isPro()) throw new Error(NEEDS_PRO.pdf);
  const { uri } = await Print.printToFileAsync({ html: chartHtml(p, picture64(p)), ...paper(), margins: { top: 34, bottom: 34, left: 34, right: 34 } });
  const f = new File(uri);
  try {
    const bytes = await f.bytes();
    if (!bytes.length) throw new Error('The PDF came out empty. Try again.');
    if (!isPro()) throw new Error(NEEDS_PRO.pdf);
    await shareBytes(bytes, fileName(p.name), 'application/pdf', 'com.adobe.pdf');
  } finally { try { if (f.exists) f.delete(); } catch (e) { console.warn('pdf cleanup', e); } }
}
