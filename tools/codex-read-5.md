# Outside read 5: the last fixes before the build (read only)

Stitchgrain is an iPhone app (Expo, React Native, TypeScript): a photo becomes a cross-stitch chart. Do not edit anything.
Read the two newest commits (`git show HEAD`, `git show HEAD~1`) against the code as it is now. HEAD~1 answers your read 4; HEAD
fixes the first half of a checklist audit. Check only what they changed:

1. `src/lib/pro.native.ts`: the keychain read again after launch (`keyUnread`), overlapping purchases (`buyRun`, `openBuys`, `crossed`).
   Can a person who paid lose Pro, or the buttons stay locked, in any order of answers?
2. `src/lib/db.native.ts`, `model.ts`, `backup.ts`: progress that is missing altogether; the left-out count.
3. `src/app/new.tsx`, `_layout.tsx`, `components/ui.tsx` (`held`, `ListScreen`): framing a photo by dragging; the list on the first page.
4. `src/app/threads/[id].tsx`, `settings.tsx`, `src/lib/print.native.ts`: who frees a button; a PDF finished after leaving the page or the app.
5. `src/lib/rate.ts` and its callers.
6. Robot: `e2e/run.sh`, `retry_rule.py`, `nothing_done.py`, flows 03, 05 and 06: a check that cannot pass on a working app, or passes on a broken one.

Declined on purpose: storing on the phone whether the rating question was asked (Apple limits it to three a year).
For each finding: file and line, what the person does, what goes wrong, how sure you are, smallest fix. Most serious first. Only
real faults, no style. End with SHIP or FIX.
