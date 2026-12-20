# Outside read 3: are Stitchgrain's fixes right? (read only)

Stitchgrain is an iPhone app (Expo, React Native, TypeScript): a photo becomes a cross-stitch chart. Do not edit anything.
The second read's findings were fixed in commit 4dbb796 (`git show 4dbb796`), and a waiting state for slow photos was added in HEAD.
Check only these, against the code as it is now:

1. Marking (`src/app/pattern/[id].tsx`, `src/components/chart-view.tsx`): can marks still be lost, doubled or undone wrongly? A stroke that
   could not be saved says so once and is not drawn, on purpose: the person draws it again. Is that true in every path?
2. Photos and temporary copies (`src/lib/photo.ts`, `temp.native.ts`, `print.native.ts`, `share.native.ts`): is anything left behind, or deleted
   while still needed (the sweep at start, the cut-out that timed out)?
3. `src/app/new.tsx`: the new opening state: can it stick, or block a second choice? The spoken messages: said once each?
4. Restore (`src/lib/store.ts` `era`), rating prompt (`rate.ts`), secure delete (`db.native.ts`).
5. The robot run (`e2e/run.sh`, `e2e/check_backup.py`, `e2e/check_shots.py`, `e2e/flows/`): any check that cannot pass on a working app, or that
   passes on a broken one.
6. `../stitchgrain-store/listing.json`, `../stitchgrain-site/`, `src/app/privacy.tsx`: anything still untrue.

For each finding: file and line, what the person does, what goes wrong, how sure you are, smallest fix. Most serious first.
Leave out matters already accepted: no small-phone robot run, no real-phone speed test. End with SHIP or FIX.
