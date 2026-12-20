// The printed chart: every stitch on exactly one page, totals that add up, names that cannot break the page (18b, 42m).
import { noneDone, type Pattern, tally } from '../model';
import { ACROSS, chartHtml, cuts, DOWN } from '../pdf';
import { setAmerican } from '../words';

const make = (w: number, h: number, name = 'Cat'): Pattern => ({ id: 'pattern1', name, made: '2026-12-20', w, h, count: 14,
  threads: ['310', '321'], cells: Array.from({ length: w * h }, (_, i) => 'AB.'[i % 3]).join('') });
afterEach(() => setAmerican(false));

test('pages cover the chart once each, and none is a sliver', () => {
  for (const page of [ACROSS, DOWN]) for (let all = 10; all <= 400; all++) {
    const c = cuts(all, page);
    expect([c[0][0], c[c.length - 1][1]]).toEqual([0, all]);
    c.forEach(([a, b], i) => { if (i) expect(a).toBe(c[i - 1][1]); expect(b - a).toBeGreaterThanOrEqual(Math.min(all, 10)); expect(b - a).toBeLessThan(page + 10); });
  }
});

test('every stitch is drawn once and the thread list adds up', () => {
  const p = make(120, 150), html = chartHtml(p, 'x'), total = tally(p, noneDone(p)).reduce((n, t) => n + t.total, 0);
  expect((html.match(/<use href="#s\d+" x=/g) ?? []).length).toBe(total);
  expect([...html.matchAll(/<td class="n">(\d+)<\/td><td class="n">/g)].reduce((n, m) => n + Number(m[1]), 0)).toBe(total);
  expect(html).toContain(`chart ${cuts(120, ACROSS).length * cuts(150, DOWN).length} of`);
});

test('a name is text, whatever is in it, and cannot turn the heading round or run off the page', () => {
  const html = chartHtml(make(20, 20, '<b>"\u0627\u0644\u0642\u0637\u0629"</b>'), 'x');
  expect(html).not.toContain('<b>');
  expect((html.match(/<bdi>&#60;b&#62;/g) ?? []).length).toBe(2);
  expect(html).toContain('overflow-wrap:anywhere');
});

test('41o: each phone gets its own spelling', () => {
  expect(chartHtml(make(20, 20), 'x')).toContain('Colours here');
  setAmerican(true);
  expect(chartHtml(make(20, 20), 'x')).not.toMatch(/colour/i);
});
