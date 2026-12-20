// Printing on the phone: a PDF that never finishes, a pattern changed meanwhile, and file names every computer accepts.
import { fileName, sharePdf } from '../print.native';
import { CHANGED, NEEDS_PRO } from '../pro-common';

const mockSay = { print: async () => ({ uri: 'file:///x.pdf' }) as { uri: string }, pro: true };
const mockShared = jest.fn(async () => undefined);
const mockApp = { currentState: 'active', back: () => {} };
jest.mock('react-native', () => ({ AppState: { get currentState() { return mockApp.currentState; }, addEventListener: (_: string, f: (s: string) => void) => { mockApp.back = () => f('active'); return { remove() {} }; } } }));
jest.mock('expo-print', () => ({ printToFileAsync: () => mockSay.print() }));
jest.mock('expo-file-system', () => ({ File: class { exists = true; bytes = async () => new Uint8Array([1]); delete() {} } }));
jest.mock('../pro', () => ({ isPro: () => mockSay.pro }));
jest.mock('../share', () => ({ shareBytes: (...a: unknown[]) => (mockShared as jest.Mock)(...a) }));
jest.mock('../temp', () => ({ dropTemp: jest.fn() }));
jest.mock('../pdf', () => ({ chartHtml: () => '<p>' }));
jest.mock('../picture64', () => ({ picture64: () => '' }));

const p = { id: 'pattern1', name: 'Cat' } as Parameters<typeof sharePdf>[0];
beforeEach(() => { mockShared.mockClear(); mockSay.pro = true; mockSay.print = async () => ({ uri: 'file:///x.pdf' }); });

test('43cz: names are safe on every computer', () => {
  expect(fileName('Biscuit / the: cat')).toBe('Biscuit  the cat.pdf');
  expect(fileName('CON')).toBe('CON pattern.pdf');
  expect(fileName('???')).toBe('pattern.pdf');
});

test('43ff: a pattern changed while its PDF was made is not handed over, nor is one once Pro has gone', async () => {
  await sharePdf(p, () => true);
  expect(mockShared).toHaveBeenCalledTimes(1);
  await expect(sharePdf(p, () => false)).rejects.toThrow(CHANGED);
  mockSay.print = async () => { mockSay.pro = false; return { uri: 'file:///x.pdf' }; };
  await expect(sharePdf(p, () => true)).rejects.toThrow(NEEDS_PRO.pdf);
  expect(mockShared).toHaveBeenCalledTimes(1);
});

test('43l: a PDF ready while another app is on screen waits for the app to come back', async () => {
  mockApp.currentState = 'background';
  const r = sharePdf(p, () => true);
  await new Promise((go) => setTimeout(go, 20));
  expect(mockShared).not.toHaveBeenCalled();
  mockApp.currentState = 'active'; mockApp.back();
  await r;
  expect(mockShared).toHaveBeenCalledTimes(1);
});

test('43fc: a PDF that never finishes ends in words', async () => {
  jest.useFakeTimers();
  mockSay.print = () => new Promise(() => {});
  const r = expect(sharePdf(p, () => true)).rejects.toThrow(/couldn't be made this time/);
  await jest.advanceTimersByTimeAsync(91_000);
  await r;
  jest.useRealTimers();
});
