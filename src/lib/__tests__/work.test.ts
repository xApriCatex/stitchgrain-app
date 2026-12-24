// The chart is made on a second thread. What crosses to it and back goes as blocks of memory: as plain lists, a portrait photo was
// near a million separate values, each turned into one and back, before the first stitch was worked out.
import { chartOf } from '../work';

jest.mock('react-native-worklets', () => ({})); // tests have one thread; the hand-over itself is the robot's to show

test('neither the photo nor the chart is ever turned into a plain list', async () => {
  const w = 160, h = 200, rgb = new Uint8Array(w * h * 3).map((_, i) => (i * 7) % 251), from = jest.spyOn(Array, 'from');
  const made = await chartOf({ w, h, rgb }, 40, 10, new Uint8Array(40 * 50).fill(1));
  const long = from.mock.calls.filter(([v]) => ((v as ArrayLike<unknown>).length ?? 0) >= 40 * 50).length;
  from.mockRestore();
  expect(made.cells).toBeInstanceOf(Int16Array);
  expect([made.w, made.h, made.cells.length]).toEqual([40, 50, 2000]);
  expect(long).toBe(0);
});
