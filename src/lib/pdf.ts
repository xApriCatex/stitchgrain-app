// The printed chart as a page of HTML, which the phone turns into a PDF. Plain drawing, no pictures to load.
import { placeAt, type Pattern, size, skeins, tally, THREAD, noneDone } from './model';
import { symbolOf } from './symbols';
import { say } from './words';

export const ACROSS = 50, DOWN = 70; // stitches to a page
const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Where each page starts and ends. A last strip under ten stitches joins the page before it, so no page is a sliver. */
export function cuts(all: number, page: number): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 0; a < all; a += page) out.push([a, Math.min(all, a + page)]);
  const last = out[out.length - 1];
  if (out.length > 1 && last[1] - last[0] < 10) { out.pop(); out[out.length - 1][1] = all; }
  return out;
}

function symbol(place: number): string {
  const s = symbolOf(place), ink = s.white ? '#fff' : '#000';
  return `<symbol id="s${place}" viewBox="0 0 14 14">${s.white ? '<rect x="1" y="1" width="12" height="12" fill="#000"/>' : ''}<path transform="translate(2 2)" d="${s.d}" ${
    s.line ? `fill="none" stroke="${ink}" stroke-width="${s.line}"` : `fill="${ink}"`}/></symbol>`;
}

function sheet(p: Pattern, [x0, x1]: [number, number], [y0, y1]: [number, number], title: string): string {
  const w = x1 - x0, h = y1 - y0, o: string[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = placeAt(p, y * p.w + x);
    if (n >= 0) o.push(`<use href="#s${n}" x="${(x - x0) * 10}" y="${(y - y0) * 10}" width="10" height="10"/>`);
  }
  let fine = '', bold = '', marks = '';
  for (let x = x0; x <= x1; x++) {
    const d = `M${(x - x0) * 10} 0V${h * 10}`;
    if (x % 10 === 0 || x === p.w) bold += d; else fine += d;
    if (x % 10 === 0) marks += `<text x="${(x - x0) * 10}" y="-5" text-anchor="middle">${x}</text>`;
  }
  for (let y = y0; y <= y1; y++) {
    const d = `M0 ${(y - y0) * 10}H${w * 10}`;
    if (y % 10 === 0 || y === p.h) bold += d; else fine += d;
    if (y % 10 === 0) marks += `<text x="-5" y="${(y - y0) * 10 + 3.5}" text-anchor="end">${y}</text>`;
  }
  // Red lines cross at the middle of the whole chart, where most people start.
  const mx = p.w / 2, my = p.h / 2;
  const mid = (mx >= x0 && mx <= x1 ? `M${(mx - x0) * 10} 0V${h * 10}` : '') + (my >= y0 && my <= y1 ? `M0 ${(my - y0) * 10}H${w * 10}` : '');
  return `<section><h3>${title}</h3><svg viewBox="-26 -18 ${w * 10 + 30} ${h * 10 + 22}" style="aspect-ratio:${w * 10 + 30}/${h * 10 + 22}">${o.join('')}<path d="${fine}" stroke="#000" stroke-width=".35" opacity=".55"/><path d="${bold}" stroke="#000" stroke-width="1.1"/>${
    mid ? `<path d="${mid}" stroke="#c00" stroke-width="1.6"/>` : ''}<g font-size="9">${marks}</g></svg></section>`;
}

export function chartHtml(p: Pattern, picture: string): string {
  const list = tally(p, noneDone(p)), s = size(p), xs = cuts(p.w, ACROSS), ys = cuts(p.h, DOWN), pages = xs.length * ys.length;
  const rows = list.map((t) => `<tr><td><svg class="k"><use href="#s${t.place}"/></svg></td><td><i style="background:${THREAD.get(t.code)!.hex}"></i></td><td>${safe(t.code)}</td><td>${safe(THREAD.get(t.code)!.name)}</td><td class="n">${t.total}</td><td class="n">${skeins(t.total, p.count)}</td></tr>`).join('');
  const charts = ys.flatMap((y, j) => xs.map((x, i) => sheet(p, x, y, `<bdi>${safe(p.name)}</bdi>: chart ${j * xs.length + i + 1} of ${pages} (across ${x[0] + 1} to ${x[1]}, down ${y[0] + 1} to ${y[1]})`))).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${safe(p.name)}</title><style>
*{box-sizing:border-box}body{margin:0;font:11px -apple-system,Helvetica,Arial,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
section{page-break-after:always;break-after:page}section:last-child{page-break-after:auto;break-after:auto}h1{font-size:24px;margin:0 0 8px}h3{font-size:11px;margin:0 0 4px}h1,h3{overflow-wrap:anywhere}
section svg:not(.k){display:block;width:auto;max-width:100%;height:auto;max-height:232mm;margin:0 auto}.pic{display:block;max-width:100%;max-height:170mm;margin:12px auto;image-rendering:pixelated}
table{width:100%;border-collapse:collapse}td,th{padding:3px 6px;text-align:left;border-bottom:.5px solid #999}tr{page-break-inside:avoid;break-inside:avoid}.n{text-align:right}.k{width:16px;height:16px;display:block;border:.5px solid #000}i{display:block;width:26px;height:14px;border:.5px solid #000}
@page{margin:12mm}</style></head><body><svg width="0" height="0" style="position:absolute"><defs>${list.map((t) => symbol(t.place)).join('')}</defs></svg>
<section><h1><bdi>${safe(p.name)}</bdi></h1><p>${p.w} by ${p.h} stitches. About ${s.wide.toFixed(1)} by ${s.high.toFixed(1)} inches (${(s.wide * 2.54).toFixed(0)} by ${(s.high * 2.54).toFixed(0)} cm) on ${p.count}-count fabric. Whole cross stitch, two strands.</p><img class="pic" src="${picture}"></section>
<section><h1>Threads</h1><table><thead><tr><th></th><th></th><th>DMC</th><th>Name</th><th class="n">Stitches</th><th class="n">Skeins</th></tr></thead><tbody>${rows}</tbody></table>
<p>Skeins are estimates with about a third spare. ${say('Colours here are approximate')}; match them to a shade card or the thread. Color data: craft-color-codes by MakeBead (makebead.com), CC BY 4.0. DMC is a trademark of its owner, which has no part in this app.</p></section>${charts}</body></html>`;
}
