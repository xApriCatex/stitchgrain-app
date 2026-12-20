// The rating question after the first pattern is kept: on the list only, once, and not lost by leaving the list too soon.
import { askAfterKeeping, noteFirstKept } from '../rate';

const mockAsk = jest.fn(async () => undefined);
const mockReady = { wait: async () => true };
jest.mock('expo-store-review', () => ({ isAvailableAsync: () => mockReady.wait(), requestReview: () => mockAsk() }));
jest.mock('react-native', () => ({ AppState: { currentState: 'active' } }));

test('asked once, after a pattern was kept, while the person is on the list', async () => {
  await askAfterKeeping(() => true);
  expect(mockAsk).not.toHaveBeenCalled(); // nothing kept yet
  noteFirstKept();
  let here = true;
  mockReady.wait = async () => { here = false; return true; };
  await askAfterKeeping(() => here);
  expect(mockAsk).not.toHaveBeenCalled(); // left while the phone was being asked
  mockReady.wait = async () => true;
  await askAfterKeeping(() => true);
  await askAfterKeeping(() => true);
  expect(mockAsk).toHaveBeenCalledTimes(1);
});
