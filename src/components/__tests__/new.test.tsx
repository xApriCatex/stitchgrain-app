// The first five minutes, on the real page inside the real navigation: the photos open on the first tap, the frame starts on the
// subject, the photo stands in while the chart is made, Keep is always in view, and Back never loses the chart.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import Home from '@/app/index';
import New from '@/app/new';
import Welcome from '@/app/welcome';
import * as photo from '@/lib/photo';
import { getData, removePattern, setSetting } from '@/lib/store';
import * as work from '@/lib/work';

jest.mock('@/lib/db', () => jest.requireActual('@/lib/db.ts')); // the browser's storage stands in for the phone's
jest.mock('@/lib/pro', () => ({ isPro: () => false, usePro: () => ({ pro: false }), NEEDS_PRO: jest.requireActual('@/lib/pro-common').NEEDS_PRO }));
jest.mock('@/lib/photo');
jest.mock('@/lib/work', () => ({ chartOf: jest.fn(), tip: () => null }));
jest.mock('@/components/chart-view', () => ({ ChartStill: () => null }));
jest.mock('@/lib/picture64', () => ({ picture64: () => 'data:,' }));
jest.mock('@shopify/react-native-skia', () => {
  const { View } = jest.requireActual('react-native');
  return { Canvas: View, Group: View, Image: () => null, FilterMode: { Nearest: 0 }, MipmapMode: { None: 0 } };
});
jest.mock('react-native-gesture-handler', () => {
  const g: object = new Proxy({}, { get: () => () => g });
  return { Gesture: { Pan: () => g, Pinch: () => g, Simultaneous: () => g }, GestureDetector: ({ children }: { children: unknown }) => children };
});

const m = photo as jest.Mocked<typeof photo>, chartOf = work.chartOf as jest.MockedFunction<typeof work.chartOf>;
const picture = (w: number, h: number) => ({ width: () => w, height: () => h }) as never;
const chart = (w = 120, h = 160): work.Made => ({ w, h, cells: new Int16Array(w * h).map((_, i) => i % 2), codes: ['310', '321'], light: 60, busy: 0.2 });
/** Lets everything already due happen. */
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const open = async (at: string) => {
  await renderRouter({ _layout: () => <Stack />, index: Home, welcome: Welcome, new: New, pro: () => <Text>Pro page</Text>, 'pattern/[id]': () => <Text>The kept chart</Text> }, { initialUrl: at });
  await settle();
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  jest.useFakeTimers();
  const box = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) } });
  for (const id of Object.keys(getData().patterns)) removePattern(id);
  setSetting('onboarded', true);
  m.pickPhoto.mockReset().mockResolvedValue({ img: picture(1200, 1600), uri: 'x' });
  m.subjectOf.mockReset().mockResolvedValue(null);
  m.squares.mockReset().mockReturnValue(picture(120, 160));
  m.pixels.mockReset().mockReturnValue({ w: 480, h: 640, rgb: new Uint8Array(0) });
  chartOf.mockReset().mockResolvedValue(chart());
});
afterEach(() => { jest.useRealTimers(); });

/** The scrolling part a thing on the page is in; null when it is always in view. */
const scroller = (name: string) => { let up = screen.getByText(name).parent; while (up && !/ScrollView/.test(String(up.type))) up = up.parent; return up; };

/** From the page with the photo in its frame to the finished chart. */
const toChart = async () => { await settle(500); await fireEvent.press(button('Make the chart')); await settle(700); };

test('one tap on the welcome page opens the photos, and only once', async () => {
  setSetting('onboarded', false);
  await open('/');
  await fireEvent.press(button('Choose a photo'));
  await settle(300);
  expect(button('Opening your photos…')).toBeDisabled();
  await settle(3000);
  expect(m.pickPhoto).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('frame')).toBeTruthy();
});

test('the empty list opens them on one tap too', async () => {
  await open('/');
  await fireEvent.press(button('Choose a photo'));
  await settle(1500);
  expect(m.pickPhoto).toHaveBeenCalledTimes(1);
});

test('no photo chosen: the page says what works best and waits; it does not open the photos again by itself', async () => {
  m.pickPhoto.mockResolvedValue(null);
  await open('/new?pick=1');
  await settle(5000);
  expect(m.pickPhoto).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Clear, bright photos/)).toBeTruthy();
  await fireEvent.press(button('Choose a photo'));
  expect(m.pickPhoto).toHaveBeenCalledTimes(2);
});

test('leaving the page before the photos open means they do not open', async () => {
  await open('/');
  await fireEvent.press(button('Choose a photo'));
  await settle(200);
  await act(async () => { router.back(); });
  await settle(3000);
  expect(m.pickPhoto).not.toHaveBeenCalled();
});

test('the frame starts on a small subject, says so, and Whole gives the whole photo back', async () => {
  m.subjectOf.mockResolvedValue(picture(1200, 1600));
  m.boxIn.mockReturnValue({ x0: 0.1, y0: 0.5, x1: 0.4, y1: 0.8 });
  await open('/new?pick=1');
  await settle(1500);
  expect(screen.getByText(/Framed on the main subject/)).toBeTruthy();
  await toChart();
  const part = m.pixels.mock.calls[0][1];
  expect(part.w).toBeLessThan(600);
  expect(part.x).toBeLessThan(120); expect(part.x + part.w).toBeGreaterThan(480); // the whole subject is inside
  await fireEvent.press(button('Back to the photo'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Whole' }));
  await toChart();
  expect(m.pixels.mock.lastCall![1]).toEqual({ x: 0, y: 0, w: 1200, h: 1600 });
});

test('the words about Whole are true for a very long photo, which it cannot hold all of', async () => {
  m.pickPhoto.mockResolvedValue({ img: picture(1000, 4000), uri: 'x' });
  m.subjectOf.mockResolvedValue(picture(1000, 4000));
  m.boxIn.mockReturnValue({ x0: 0.4, y0: 0.45, x1: 0.6, y1: 0.55 });
  await open('/new?pick=1');
  await settle(1500);
  expect(screen.getByText('Framed on the main subject. Tap Whole to zoom out, or drag and pinch.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Whole' }));
  await toChart();
  expect(m.pixels.mock.lastCall![1]).toMatchObject({ w: 1000, h: 2000 }); // zoomed out, and half of the photo still outside
});

test('Make the chart waits while another photo is on its way: Stop waiting is in its place, in view, and gives it back', async () => {
  let arrive = (_: never) => {};
  await open('/new?pick=1');
  await settle(1500); await settle(500);
  expect(button('Make the chart')).toBeEnabled();
  m.pickPhoto.mockReturnValue(new Promise((r) => { arrive = r; }));
  await fireEvent.press(button('Choose another photo'));
  expect(screen.queryByRole('button', { name: 'Make the chart' })).toBeNull();
  expect(scroller('Stop waiting')).toBeNull();
  await settle(500);
  await fireEvent.press(button('Stop waiting'));
  // The second half of a double tap on it makes no chart, and the button does not look as if it would.
  await settle(200);
  expect(button('Make the chart')).toBeDisabled();
  await fireEvent.press(button('Make the chart'));
  await settle(500);
  expect(screen.getByTestId('frame')).toBeTruthy();
  expect(chartOf).not.toHaveBeenCalled();
  expect(button('Make the chart')).toBeEnabled();
  // Chosen again, and this time it comes: the chart is made from the new photo.
  await fireEvent.press(button('Choose another photo'));
  expect(screen.queryByRole('button', { name: 'Make the chart' })).toBeNull();
  const next = picture(900, 900);
  await act(async () => { arrive({ img: next, uri: 'y' } as never); });
  await toChart();
  expect(m.pixels.mock.lastCall![0]).toBe(next);
});

test('a subject found late never moves a frame the person has already set', async () => {
  let found = (_: never) => {};
  m.subjectOf.mockReturnValue(new Promise((r) => { found = r; }));
  m.boxIn.mockReturnValue({ x0: 0.1, y0: 0.5, x1: 0.4, y1: 0.8 });
  await open('/new?pick=1');
  await settle(1500);
  await fireEvent.press(button('Closer'));
  await act(async () => { found(picture(1200, 1600)); });
  expect(screen.queryByText(/Framed on the main subject/)).toBeNull();
  await toChart();
  expect(m.pixels.mock.calls[0][1].w).toBeCloseTo(960, 5);
});

test('while the chart is made the photo stands in for it, and Keep waits', async () => {
  let done = (_: work.Made) => {};
  chartOf.mockReturnValue(new Promise((r) => { done = r; }));
  await open('/new?pick=1');
  await settle(1500);
  await toChart();
  expect(screen.getByTestId('squares')).toBeTruthy();
  expect(screen.getByText('Making the chart…')).toBeTruthy();
  expect(button('Keep this pattern')).toBeDisabled();
  await act(async () => { done(chart()); });
  expect(screen.queryByTestId('squares')).toBeNull();
  expect(button('Keep this pattern')).toBeEnabled();
});

test('Back from the chart is back to the photo, with the chart still there when it is made again', async () => {
  await open('/');
  await fireEvent.press(button('Choose a photo'));
  await settle(1500);
  await toChart();
  expect(screen.getByText(/120 by 160 stitches/)).toBeTruthy();
  await act(async () => { router.back(); });
  expect(screen.getByTestId('frame')).toBeTruthy();
  await toChart();
  expect(chartOf).toHaveBeenCalledTimes(1); // the same part of the photo needs no second making
  expect(screen.getByText(/120 by 160 stitches/)).toBeTruthy();
  // From the photo, Back does leave.
  await act(async () => { router.back(); });
  await act(async () => { router.back(); });
  expect(screen.getByText('No patterns yet')).toBeTruthy();
});

test("each page's one main button is always in view, and the chart page starts at its top", async () => {
  setSetting('onboarded', false);
  await open('/');
  expect(scroller('Stitch your own photo.')).not.toBeNull(); // the test can tell the two apart
  expect(scroller('Choose a photo')).toBeNull();
  await fireEvent.press(button('Choose a photo'));
  await settle(1500);
  expect(scroller('Make the chart')).toBeNull();
  const before = scroller('Choose another photo');
  await toChart();
  expect(scroller('Size')).not.toBeNull();
  expect(scroller('Size') === before).toBe(false); // a scrolling part of its own, not the last page's left half way down
});

test('a double tap on Make the chart does not also keep the chart, unseen', async () => {
  await open('/new?pick=1');
  await settle(1500);
  await toChart();
  await fireEvent.press(button('Back to the photo'));
  await settle(1000);
  await fireEvent.press(button('Make the chart')); // made already, so Keep is ready at once and in the same place
  await settle(200);
  expect(button('Keep this pattern')).toBeDisabled(); // and looks it: a button that ignores a tap must not look ready
  await fireEvent.press(button('Keep this pattern'));
  await settle(500);
  expect(getData().patterns).toEqual({});
  expect(button('Keep this pattern')).toBeEnabled();
  await fireEvent.press(button('Keep this pattern'));
  expect(Object.values(getData().patterns)).toHaveLength(1);
});

test('naming the pattern: the page moves the box above the keyboard, and dragging it puts the keyboard away so Keep can be reached', async () => {
  await open('/new?pick=1');
  await settle(1500);
  await toChart();
  // The keyboard itself is the phone's: the robot run opens it on this box, drags the page and presses Keep.
  const page = scroller('Size')!;
  expect(page.props).toMatchObject({ automaticallyAdjustKeyboardInsets: true, keyboardDismissMode: 'on-drag' });
  expect(page.queryAll((n) => n.props.accessibilityLabel === 'Name of the pattern').length).toBeGreaterThan(0);
  expect(scroller('Keep this pattern')).toBeNull();
});

test('Keep is outside the scrolling part, saves the pattern and goes on to it; Back from there is the list', async () => {
  await open('/');
  await fireEvent.press(button('Choose a photo'));
  await settle(1500);
  await toChart();
  expect(scroller('Keep this pattern')).toBeNull();
  await fireEvent.press(button('Keep this pattern'));
  await settle(1000);
  expect(screen.getByText('The kept chart')).toBeTruthy();
  expect(Object.values(getData().patterns)).toHaveLength(1);
  await act(async () => { router.back(); });
  await settle(1000);
  await waitFor(() => expect(screen.getByText('Your patterns')).toBeTruthy());
});
