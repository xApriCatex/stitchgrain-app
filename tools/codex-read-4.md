# Outside read 4: are the audit's fixes right? (read only)

Stitchgrain is an iPhone app (Expo, React Native, TypeScript): a photo becomes a cross-stitch chart. Do not edit anything.
A checklist audit's findings were fixed in commit d57f090 (`git show d57f090`). Check only what that commit changed, against
the code as it is now:

1. Purchase (`src/lib/pro.native.ts`): the limit on a purchase that never answers (`armBuyTimer`, `buyBackOnScreen`); a keychain
   that could not be read (`recall`); the Restore clock. Can a person who paid be left without Pro, can Buy open twice, can
   someone who was refunded keep Pro for good?
2. Storage (`src/lib/store.ts`, `db.native.ts`): damaged copies now get ids of their own ("~" plus random). Is the SQL right for
   ids with and without "~"; are the left-out count and delete right? Is a change refused exactly when it should be?
3. PDF and sharing (`print.native.ts`, `share.native.ts`, `src/app/threads/[id].tsx`, `src/app/settings.tsx`): the button is freed
   when the share sheet goes up. Can that cause a second sheet, a lost message or a file deleted while still needed?
4. Rating (`src/lib/rate.ts`, `src/app/index.tsx`, `src/app/new.tsx`): asked once, only on the list, after the first pattern kept?
5. Robot run (`e2e/run.sh`, `e2e/retry_rule.py`, `e2e/flows/03-threads.yaml`): a check that cannot pass on a working app, a real fault
   that is now retried or hidden, a shell mistake (macOS bash 3.2, `set -uo pipefail`).
6. New tests (`src/lib/__tests__/sweep-2026-12-20.test.ts`, `print-native.test.ts`, and the tests added to the others): any that would
   still pass with the fault put back.

For each finding: file and line, what the person does, what goes wrong, how sure you are, smallest fix. Most serious first.
Leave out matters already accepted: no small-phone robot run, no real-phone speed test. End with SHIP or FIX.
