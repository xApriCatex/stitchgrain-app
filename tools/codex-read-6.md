# Outside read 6: are the last four findings closed? (read only)

Do not edit anything. Two iPhone apps (Expo, React Native, TypeScript) share code: Stitchgrain (this folder) and `../petalday`.
Your last read found: (1) damaged stitch marks forgotten by the backup warning at a later start, (2) an Ask to Buy wait arriving during
Restore freeing its buttons, (3) a purchase rejected after Restore began freeing them, (4) the robot reusing an earlier try's
screenshot. Read `git diff 75e99d9 HEAD` here, and in `../petalday` `git diff b4e89e5 HEAD -- src/lib e2e`.

For each of the four: closed or not, with file and line. Then only new faults these changes introduce that a person or the robot run
could really meet: what happens, how sure you are, smallest fix. No style. End with one verdict per app: SHIP or FIX.
