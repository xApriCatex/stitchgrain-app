# Outside read 2: Stitchgrain 1.0 against the house checklist (read only)

Stitchgrain is an iPhone app (Expo, React Native, TypeScript): a photo becomes a cross-stitch chart in DMC threads, with a
shopping list and stitch marking. Free: one kept pattern. Pro, bought once: any number of patterns and a printable PDF.
You are the outside reviewer. Do not edit anything.

1. `tools/codex-read-1.md` was the first brief. Its seven findings were fixed in the newest commit (`git show HEAD`). Check each fix
   is right and broke nothing: interrupted strokes and Undo, fast strokes reading stale progress (`src/app/pattern/[id].tsx`,
   `src/components/chart-view.tsx`), photo copies deleted (`src/lib/temp.native.ts`, `photo.ts`), photos shrunk while read,
   the missed cut-out message and stale charts (`src/app/new.tsx`), the free limit now met at saving.
2. Read `../APP-CHECKLIST.md`, every rule marked [all], [iOS], [Expo], [native], [data], [code], [store] and "all with a purchase".
   Check the code against it and report only rules that are broken, by number, with file and line. Say which you could not check.
3. Read `../stitchgrain-store/listing.json`, `../stitchgrain-site/index.html` and `privacy.html`, and `src/app/privacy.tsx`: report any sentence
   the code does not make true, any keyword that repeats the name or subtitle, and anything Apple would refuse.
4. Read `.maestro/` or `e2e/` and the two workflows: steps that cannot pass, or that would pass with the feature broken.

For each finding: file and line, what the person does, what goes wrong, how sure you are, and the smallest fix. Most serious first.
No style remarks. End with SHIP or FIX.
