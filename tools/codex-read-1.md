# Outside read: Stitchgrain 1.0 (read only)

Stitchgrain is an iPhone app (Expo, React Native, TypeScript). A person chooses a photo; the app turns it into a
cross-stitch chart in DMC threads, works out what to buy, and lets them mark stitches on the chart. Free: one kept pattern.
Pro, bought once: any number of patterns and a printable PDF. Nothing leaves the phone.

You are the outside reviewer. Do not edit anything. Find faults that would lose someone's work, give a wrong chart or
shopping list, crash, or get the app refused by Apple. Read in this order:

- `src/lib/model.ts`, `src/lib/store.ts`, `src/lib/db.native.ts`, `src/lib/backup.ts`: patterns and marks are months of work
- `src/components/chart-view.tsx`, `src/app/pattern/[id].tsx`: gestures and marking (a fast stroke runs on the UI thread and
  reports to React; can marks be lost, doubled, or undone wrongly? is it fast enough for a 160 by 320 chart?)
- `src/lib/chart.ts`, `src/lib/work.ts`: the chart is made on a second worklet runtime. Is every function and constant
  it reaches safe there with the installed react-native-worklets (file-level 'worklet' directive, module constants, Maps)?
- `src/lib/photo.ts`, `modules/cut-out/`: orientation, memory, leftover temporary files holding the person's photo
- `src/lib/pdf.ts`, `src/lib/print.native.ts`: page breaks, symbols, totals, escaping
- `src/app/new.tsx`, `src/app/index.tsx`, `src/app/threads/[id].tsx`: races, wrong words, the free limit
- `src/lib/pro*.ts`, `src/app/pro.tsx`, `src/app/privacy.tsx`: purchase honesty and privacy claims against the code

For each finding: file and line, what the person does, what goes wrong, how sure you are, and the smallest fix. Most serious
first. No style remarks. End with SHIP or FIX.
