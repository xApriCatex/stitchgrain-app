// The rating question in the real pages and the real navigation: asked at a success, once, after a pause; never after a failure,
// on opening the app, or for a moment that has passed. Only Apple's own prompt, the photo and the drawing are stand-ins.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AppState } from 'react-native';

import RootLayout from '@/app/_layout';
import Home from '@/app/index';
import New from '@/app/new';
import PatternPage from '@/app/pattern/[id]';
import type { Pattern } from '@/lib/model';
import { type Asked, noteLeft } from '@/lib/rate';
import { getData, markStitches, replaceAll, setSetting } from '@/lib/store';
import * as photo from '@/lib/photo';
import * as work from '@/lib/work';

const mockAsk = jest.fn(async () => {});
jest.mock('expo-store-review', () => ({ isAvailableAsync: async () => true, requestReview: () => mockAsk() }));
jest.mock('@/lib/db', () => jest.requireActual('@/lib/db.ts')); // the browser's storage stands in for the phone's
jest.mock('@/lib/pro', () => ({ isPro: () => true, usePro: () => ({ pro: true }), startPro: async () => {}, NEEDS_PRO: jest.requireActual('@/lib/pro-common').NEEDS_PRO }));
jest.mock('@/lib/share', () => ({ sweepShares: () => {} }));
jest.mock('@/lib/temp', () => ({ sweepTemp: () => {}, dropTemp: () => {} }));
jest.mock('@/lib/photo');
jest.mock('@/lib/picture64', () => ({ picture64: () => 'data:,' }));
jest.mock('@/lib/work', () => ({ chartOf: jest.fn(), tip: () => null }));
jest.mock('@/components/swatch', () => ({ Swatch: () => null }));
type Chart = { onMark?: (cells: number[], end: boolean) => void; onHand?: (n: 1 | -1) => void };
const mockChart: { props: Chart } = { props: {} };
jest.mock('@/components/chart-view', () => ({ ChartStill: () => null, ChartView: (p: Chart) => { mockChart.props = p; return null; } }));
jest.mock('@shopify/react-native-skia', () => {
  const { View } = jest.requireActual('react-native');
  return { Canvas: View, Group: View, Image: () => null, FilterMode: { Nearest: 0 }, MipmapMode: { None: 0 } };
});
jest.mock('react-native-gesture-handler', () => {
  const g: object = new Proxy({}, { get: () => () => g }), { View } = jest.requireActual('react-native');
  return { Gesture: { Pan: () => g, Pinch: () => g, Simultaneous: () => g }, GestureDetector: ({ children }: { children: unknown }) => children, GestureHandlerRootView: View };
});

const m = photo as jest.Mocked<typeof photo>, chartOf = work.chartOf as jest.MockedFunction<typeof work.chartOf>;
const picture = (w: number, h: number) => ({ width: () => w, height: () => h }) as never;
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const asked = () => getData().settings.rateAsked;
const cells = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const first = () => Object.keys(getData().patterns)[0];

let onApp: ((s: string) => void)[] = [];
const refuse = { rate: false, all: false };
/** Saved patterns as an earlier start left them: this many stitches done, and what was noted about asking. */
function before(done: number | null, rateAsked?: Asked) {
  const patterns: Record<string, Pattern> = done === null ? {} : { pattern1: { id: 'pattern1', name: 'Biscuit', made: '2026-12-22', w: 60, h: 60, cells: 'A'.repeat(3600), threads: ['310'], count: 14 } };
  replaceAll({ patterns, done: done === null ? {} : { pattern1: '0'.repeat(900) }, settings: { onboarded: true } });
  if (done) markStitches('pattern1', cells(0, done), true);
  setSetting('rateAsked', rateAsked);
}
const open = async (at = '/') => { await renderRouter({ _layout: RootLayout, index: Home, new: New, 'pattern/[id]': PatternPage }, { initialUrl: at }); await settle(); };
const keepOne = async () => {
  await act(async () => { router.push('/new'); });
  await settle(1000);
  await fireEvent.press(button('Choose a photo')); await settle(1000);
  await fireEvent.press(button('Make the chart')); await settle(700);
  await fireEvent.press(button('Keep this pattern')); await settle(100);
};
/** A finger landing on a thing, lifting from it or being taken over by the phone, and how many are on the screen after that. */
const finger = (on: Parameters<typeof fireEvent>[0], what: 'touchStart' | 'touchEnd' | 'touchCancel', left: number) => fireEvent(on, what, { nativeEvent: { touches: Array.from({ length: left }, () => ({})) } });
const goMarking = async () => { await act(async () => { router.push('/pattern/pattern1'); }); await settle(600); await fireEvent.press(screen.getByRole('radio', { name: 'Mark stitches' })); };
const stroke = async (from: number, to: number) => { await act(async () => { mockChart.props.onHand!(1); mockChart.props.onMark!(cells(from, to), false); mockChart.props.onMark!([], true); mockChart.props.onHand!(-1); }); };

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  onApp = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, f) => { onApp.push(f as (s: string) => void); return { remove() {} } as never; });
  (AppState as { currentState: string }).currentState = 'active';
  const box = new Map<string, string>();
  refuse.rate = refuse.all = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, removeItem: (k: string) => box.delete(k),
    setItem: (k: string, v: string) => {
      if (refuse.all || (refuse.rate && JSON.parse(v).settings?.rateAsked !== JSON.parse(box.get(k) ?? '{}').settings?.rateAsked)) throw new Error('full');
      box.set(k, v);
    } } });
  noteLeft();
  mockAsk.mockReset().mockResolvedValue(undefined);
  m.pickPhoto.mockReset().mockResolvedValue({ img: picture(1200, 1600), uri: 'x' });
  m.subjectOf.mockReset().mockResolvedValue(null);
  m.squares.mockReset().mockReturnValue(null);
  m.pixels.mockReset().mockReturnValue({ w: 480, h: 640, rgb: new Uint8Array(0) });
  chartOf.mockReset().mockResolvedValue({ w: 120, h: 160, cells: new Int16Array(19200), codes: ['310'], light: 60, busy: 0.2 });
});
afterEach(() => { jest.useRealTimers(); });

test('a first pattern is kept: asked once, after three quiet seconds on its page, and written down first', async () => {
  before(null);
  await open();
  expect(asked()).toBe(0);
  await keepOne();
  await settle(2000);
  expect(mockAsk).not.toHaveBeenCalled();
  // Looked at here and judged below: the app lets nothing thrown by Apple's prompt through, a failed check in it included.
  let noted: unknown = 'never asked';
  mockAsk.mockImplementation(async () => { noted = asked(); });
  await settle(2000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
  expect(noted).toBe(1);
  // Not a second time for the same moment: not here, not on the list, not for a second pattern.
  await settle(10_000);
  await act(async () => { router.back(); }); await settle(10_000);
  await keepOne(); await settle(10_000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('someone who goes straight back to the list is asked there', async () => {
  before(null);
  await open();
  await keepOne();
  await act(async () => { router.back(); });
  await settle(1000);
  expect(mockAsk).not.toHaveBeenCalled();
  await settle(2000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('never while a finger is on the chart', async () => {
  before(null);
  await open();
  await keepOne();
  await act(async () => { mockChart.props.onHand!(1); });
  await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await act(async () => { mockChart.props.onHand!(-1); });
  await settle(2000);
  expect(mockAsk).not.toHaveBeenCalled();
  await settle(2000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('never under a finger held still on the list, whichever of two lifts first', async () => {
  before(null);
  await open();
  await keepOne();
  await act(async () => { router.back(); }); await settle(500);
  const list = screen.getByText('Your patterns');
  await finger(list, 'touchStart', 1); await settle(10_000);
  await finger(list, 'touchStart', 2); await settle(10_000);
  await finger(list, 'touchEnd', 1); await settle(10_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await finger(list, 'touchEnd', 0); await settle(1000);
  expect(mockAsk).not.toHaveBeenCalled(); // the pause starts when it lifts
  await settle(1500);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('nor under one that landed while the list was still sliding back in', async () => {
  before(null);
  await open();
  await keepOne();
  const list = screen.getByText('Your patterns', { includeHiddenElements: true });
  await finger(list, 'touchStart', 1);
  await act(async () => { router.back(); }); await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await finger(list, 'touchEnd', 0); await settle(2500);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test.each(['touchEnd', 'touchCancel'] as const)('never under a finger held still on the controls under the chart, until its %s', async (over) => {
  before(null);
  await open();
  await keepOne();
  const controls = screen.getByRole('radio', { name: 'Look around' });
  await finger(controls, 'touchStart', 1); await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await finger(controls, over, 0); await settle(2000);
  expect(mockAsk).not.toHaveBeenCalled();
  await settle(2000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('a rating belongs to the pattern it was earned with: opening another one ends the moment, opening that one does not', async () => {
  before(0, 0);
  await open();
  await keepOne();
  await act(async () => { router.back(); }); await settle(1000);
  await act(async () => { router.push('/pattern/pattern1'); }); await settle(10_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await act(async () => { router.back(); }); await settle(10_000);
  expect([mockAsk.mock.calls.length, asked()]).toEqual([0, 0]); // over, not only waiting for the list
  const had = Object.keys(getData().patterns);
  await keepOne();
  const mine = Object.keys(getData().patterns).find((id) => !had.includes(id))!;
  await act(async () => { router.back(); }); await settle(1000);
  await act(async () => { router.push(`/pattern/${mine}`); }); await settle(4000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('fault (a): the app is left before the question comes; hours later nothing pops up, and the next success earns it again', async () => {
  before(null);
  await open();
  await keepOne();
  await settle(1000);
  await act(async () => { onApp.forEach((f) => f('background')); });
  await settle(3 * 3600_000);
  await act(async () => { onApp.forEach((f) => f('active')); });
  await settle(60_000);
  expect(mockAsk).not.toHaveBeenCalled();
  expect(asked()).toBe(0); // not counted as asked either
  await act(async () => { router.back(); }); await settle(1000);
  await keepOne(); await settle(4000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('fault (a), a phone that slept: coming back ends the moment even when the going was never heard', async () => {
  before(null);
  await open();
  await keepOne();
  await act(async () => { onApp.forEach((f) => f('active')); }); // the only clock that counts stood still
  await settle(60_000);
  expect([mockAsk.mock.calls.length, asked()]).toEqual([0, 0]);
});

test('fault (a), without leaving: two minutes after the success the moment is over', async () => {
  before(null);
  await open();
  await keepOne();
  await act(async () => { mockChart.props.onHand!(1); });
  await settle(121_000);
  await act(async () => { mockChart.props.onHand!(-1); });
  await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
});

test('fault (b): when the phone refuses to save that it asked, nothing is asked and nothing is remembered as asked', async () => {
  before(null);
  await open();
  refuse.rate = true;
  await keepOne(); await settle(10_000);
  expect(mockAsk).not.toHaveBeenCalled();
  expect(asked()).toBe(0);
  refuse.rate = false;
  await settle(60_000);
  expect(mockAsk).not.toHaveBeenCalled(); // that moment is gone
  await act(async () => { router.back(); }); await settle(1000);
  await keepOne(); await settle(4000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('fault (c): a chart that still has the background they asked to leave out is no success', async () => {
  m.subjectOf.mockResolvedValue(picture(1200, 1600));
  m.boxIn.mockReturnValue(null);
  m.stitchesIn.mockReturnValue(null); // hardly any of the subject is in the frame
  before(null);
  await open();
  await act(async () => { router.push('/new'); }); await settle(1000);
  await fireEvent.press(button('Choose a photo')); await settle(1000);
  await fireEvent.press(button('Make the chart')); await settle(700);
  await fireEvent.press(screen.getByRole('radio', { name: 'Leave it bare' })); await settle(200);
  expect(screen.getByText(/the background is still in the chart/)).toBeTruthy();
  await fireEvent.press(button('Keep this pattern')); await settle(20_000);
  expect(Object.keys(getData().patterns)).toHaveLength(1);
  expect(mockAsk).not.toHaveBeenCalled();
});

test('a pattern that could not be saved is followed by its message and no question', async () => {
  before(null);
  await open();
  refuse.all = true;
  await keepOne(); await settle(20_000);
  expect(getData().patterns).toEqual({});
  refuse.all = false;
  await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
});

test('something that fails right after a success ends the moment: its message is not followed by the question', async () => {
  before(null);
  await open();
  await keepOne();
  await fireEvent.press(screen.getByRole('radio', { name: 'Mark stitches' }));
  refuse.all = true;
  await stroke(0, 5);
  refuse.all = false;
  await settle(20_000);
  expect(mockAsk).not.toHaveBeenCalled();
});

test('updating from 1.0.1: nobody is asked on opening, and what the old version used up is written down', async () => {
  for (const [done, is] of [[null, 0], [0, 0], [99, 0], [150, 1], [2500, 2]] as const) {
    before(done, undefined);
    await open();
    await settle(180_000);
    expect([done, asked(), mockAsk.mock.calls.length]).toEqual([done, is, 0]);
    await screen.unmount();
  }
});

test('someone the first question missed is asked at a hundred stitches; a stroke short of it asks nothing', async () => {
  before(60, 0);
  await open();
  await goMarking();
  await stroke(60, 95); await settle(10_000);
  expect(mockAsk).not.toHaveBeenCalled();
  await stroke(95, 105); await settle(4000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
  await stroke(105, 210); await settle(10_000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('the second and last question is at two thousand stitches', async () => {
  before(1990, 1);
  await open();
  await goMarking();
  await stroke(1990, 2010); await settle(4000);
  expect([mockAsk.mock.calls.length, asked()]).toEqual([1, 2]);
  await stroke(2010, 2210); await settle(10_000);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('rule 41r: marks taken back before the question comes mean it does not', async () => {
  before(95, 0);
  await open();
  await goMarking();
  await stroke(95, 105); await settle(1000);
  await fireEvent.press(button('Undo')); await settle(10_000);
  expect(mockAsk).not.toHaveBeenCalled();
  expect(first()).toBe('pattern1');
});
