"""Writes the thread list (src/lib/dmc.ts) and the test pictures with the judged script's numbers.

Run from research/craft-apps/proto: python ../../../stitchgrain/tools/chart-fixtures.py
The pictures are scikit-image's own free samples (NASA portrait, CC0 cat and coffee cup), already at chart size.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path.cwd()))
import a7  # noqa: E402
from a3 import lone4  # noqa: E402
from common2 import fit, pictures  # noqa: E402

APP = Path(__file__).resolve().parent.parent
OUT = APP / "src" / "lib" / "__tests__" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

rows, _ = a7.palette("dmc-floss")
lines = [f"  {{ code: {json.dumps(str(r['code']))}, name: {json.dumps(r['name'])}, hex: '{r['hex'].lower()}' }}," for r in rows]
(APP / "src" / "lib" / "dmc.ts").write_text(
    "// Written by tools/chart-fixtures.py. Color data: craft-color-codes by MakeBead (https://makebead.com), CC BY 4.0.\n"
    "// Screen colours are close, never exact: the shop's own shade card decides.\n"
    "import type { Thread } from './chart';\n\nexport const DMC: Thread[] = [\n" + "\n".join(lines) + "\n];\n", encoding="utf-8", newline="\n")

ref = []
for name, im in pictures():
    if name not in ("astronaut", "chelsea", "coffee"):
        continue
    w = 140; h = round(im.shape[0] * w / im.shape[1])
    small = cv2.resize(fit(im, 900), (w, h), interpolation=cv2.INTER_AREA)
    small.tofile(OUT / f"{name}.bin")
    out, l, _, (light, busy) = a7.chart(small, "dmc-floss")
    lab = lambda x: cv2.cvtColor(x.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)  # noqa: E731
    far = a7.de2000(lab(small), lab(out))
    ref.append(dict(name=name, w=w, h=h, colours=len(np.unique(l)), mid=round(float(np.median(far)), 2), worst=round(float(np.quantile(far, .9)), 2),
                    lone=round(float(lone4(l)), 4), light=round(light, 1), busy=round(busy, 3)))
    print(ref[-1])
(OUT / "charts.json").write_text(json.dumps(ref, indent=1) + "\n", encoding="utf-8", newline="\n")
print(len(rows), "threads")

# The welcome page's chart: the same CC0 cat, through the app's own engine (node writes it; see tools/sample.cjs).
