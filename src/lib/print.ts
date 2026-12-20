// Browser preview: hands over the page itself. The phone makes a real PDF (print.native.ts).
import { CHANGED, NEEDS_PRO } from './pro-common';
import { isPro } from './pro';
import type { Pattern } from './model';
import { chartHtml } from './pdf';
import { picture64 } from './picture64';
import { shareText } from './share';

export async function sharePdf(p: Pattern, same: () => boolean, opening?: () => void) {
  if (!isPro()) throw new Error(NEEDS_PRO.pdf);
  await shareText(chartHtml(p, picture64(p)), 'chart.html', 'text/html', same, CHANGED, opening);
}
