// The rating moment by itself (lib/rate.ts): what may change while the phone is being asked, and what the phone may refuse.
// components/__tests__/rating.test.tsx has the same rules in the real pages.
import { makeBackup, readBackup } from '../backup';
import { blank, checkData, type Data, mark, noneDone, type Pattern } from '../model';
import { type Asked, askNow, noteKept, noteLeft, noteMarked, noteOpened, noteTrouble } from '../rate';

const mockAsk = jest.fn(async () => {});
const mockPhone = { ready: async () => true, state: 'active' };
jest.mock('expo-store-review', () => ({ isAvailableAsync: () => mockPhone.ready(), requestReview: () => mockAsk() }));
jest.mock('react-native', () => ({ AppState: { get currentState() { return mockPhone.state; } } }));

const p: Pattern = { id: 'pattern1', name: 'Biscuit', made: '2026-12-22', w: 60, h: 60, cells: 'A'.repeat(3600), threads: ['310'], count: 14 };
const some = (n: number) => mark(p, noneDone(p), Array.from({ length: n }, (_, i) => i), true);
let d: Data, saved: Asked[];
const save = (n: Asked) => { d = { ...d, settings: { ...d.settings, rateAsked: n } }; saved.push(n); return true; };
const ask = (still = () => true) => askNow(() => d, save, still);
beforeEach(() => {
  d = { ...blank(), patterns: { pattern1: p }, done: { pattern1: some(0) }, settings: { onboarded: true, rateAsked: 0 } };
  saved = []; mockPhone.ready = async () => true; mockPhone.state = 'active';
  mockAsk.mockReset().mockResolvedValue(undefined);
  noteLeft();
});

test('nothing earned, nothing asked; one success, one question', async () => {
  await ask();
  expect(mockAsk).not.toHaveBeenCalled();
  noteKept('pattern1');
  await Promise.all([ask(), ask(), ask()]);
  await ask();
  expect([mockAsk.mock.calls.length, saved]).toEqual([1, [1]]);
});

test('anything that changes while the phone is being asked stops it', async () => {
  const meanwhile: [string, () => void][] = [
    ['the page was left', () => { here = false; }], ['the app was left', () => { mockPhone.state = 'inactive'; }], ['something failed', noteTrouble], ['another pattern was opened', () => noteOpened('pattern2')],
    ['the pattern was deleted', () => { d = { ...d, patterns: {}, done: {} }; }], ['it was asked by another way', () => { d = { ...d, settings: { ...d.settings, rateAsked: 1 } }; }],
  ];
  let here = true;
  for (const [what, change] of meanwhile) {
    here = true; mockPhone.state = 'active';
    d = { ...d, patterns: { pattern1: p }, done: { pattern1: some(0) }, settings: { onboarded: true, rateAsked: 0 } };
    noteKept('pattern1');
    mockPhone.ready = async () => { change(); return true; };
    await ask(() => here);
    expect([what, mockAsk.mock.calls.length, saved]).toEqual([what, 0, []]);
    noteLeft();
  }
});

test('opening the pattern itself changes nothing; opening another ends its moment for good', async () => {
  noteKept('pattern1'); noteOpened('pattern2'); noteOpened('pattern1');
  await ask();
  expect(mockAsk).not.toHaveBeenCalled();
  noteKept('pattern1'); noteOpened('pattern1');
  await ask();
  expect(mockAsk).toHaveBeenCalledTimes(1);
});

test('a prompt the phone could not put up was not asked: the note is taken back, and the next success asks', async () => {
  noteKept('pattern1');
  mockAsk.mockRejectedValueOnce(new Error('no window'));
  await ask();
  expect([d.settings.rateAsked, saved]).toEqual([0, [1, 0]]);
  await ask();
  expect(mockAsk).toHaveBeenCalledTimes(1);
  noteKept('pattern1');
  await ask();
  expect([mockAsk.mock.calls.length, d.settings.rateAsked]).toEqual([2, 1]);
});

test('the moment is over after two minutes, whatever the phone\'s own clock says', async () => {
  noteKept('pattern1');
  const steady = performance.now(), wall = Date.now();
  const now = jest.spyOn(performance, 'now').mockReturnValue(steady + 121_000);
  jest.spyOn(Date, 'now').mockReturnValue(wall - 3600_000); // set back an hour meanwhile
  await ask();
  now.mockReturnValue(steady + 1000);
  await ask();
  expect(mockAsk).not.toHaveBeenCalled(); // gone, not only waiting
});

test('every further hundred stitches is a success of its own', async () => {
  const step = async (from: number, to: number) => { d = { ...d, done: { pattern1: some(to) } }; noteMarked(d, 'pattern1', from); mockPhone.ready = async () => true; await ask(); return mockAsk.mock.calls.length; };
  expect(await step(0, 99)).toBe(0);
  mockAsk.mockRejectedValueOnce(new Error('no window')); // the hundredth is missed
  expect(await step(99, 110)).toBe(1);
  expect(await step(110, 199)).toBe(1);
  expect(await step(199, 200)).toBe(2);
});

test('the note is about this phone: a backup leaves it out, so 1.0.1 can still read one, and a damaged one is set aside', () => {
  d.settings.rateAsked = 1;
  expect(JSON.parse(makeBackup(d)).settings).toEqual({ onboarded: true });
  expect(readBackup(makeBackup(d)).next.settings).toEqual({ onboarded: true });
  expect(checkData({ settings: { onboarded: true, rateAsked: 2 } })).toMatchObject({ data: { settings: { rateAsked: 2 } }, bad: [] });
  for (const v of [3, -1, 0.5, '1', null]) expect(checkData({ settings: { rateAsked: v } }).bad).toEqual([{ list: 'settings', id: 'rateAsked' }]);
});
