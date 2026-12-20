"""Second line against blank screens: checks the robot run's screenshots (App Pipeline/PLAYBOOK-qa.md).

    python3 check_shots.py <folder with the .png screenshots>

Stitchgrain's screens are text and a chart on a plain background, so what is measured is ink: the share of
pixels that differ clearly from the screen's own background colour. A screen that drew nothing (white, black or the
splash colour) has almost none; every real Stitchgrain screen has text. Prints every value; fails when an expected
screenshot is missing or a screen is below the floor.
"""
import re
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

# A blank or splash-only screen is below 0.005; the sparsest real screen has a title, a picture outline and buttons.
FLOOR = 0.01
# Every screenshot the flows take, read from the flows themselves so the two can't drift apart (43as).
EXPECTED = sorted(n for f in (Path(__file__).parent / 'flows').glob('*.yaml')
                  for n in re.findall(r'^- takeScreenshot: (\S+)$', f.read_text(encoding='utf-8'), re.M))


def ink(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((300, 650))
    px = list(im.getdata())
    bg = Counter(px).most_common(1)[0][0]
    far = sum(1 for p in px if abs(p[0] - bg[0]) + abs(p[1] - bg[1]) + abs(p[2] - bg[2]) > 60)
    return far / len(px)


# These must show a chart, not only the words round it: its part of the screen holds many different colours.
CHARTS = {'04-chart': 6, '05-pattern': 6, '07-marked': 6}


def colours(path):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    part = im.crop((int(w * .2), int(h * .22), int(w * .8), int(h * .42))).resize((120, 90), Image.NEAREST)
    n = Counter((r // 24, g // 24, b // 24) for r, g, b in part.getdata())
    return sum(1 for v in n.values() if v >= 10)


def main():
    folder = Path(sys.argv[1])
    found = {p.stem: p for p in folder.rglob('*.png') if 'driver-died' not in str(p)}  # a robot-driver retry's first try is not this run's screen
    bad = [] if EXPECTED else ['the flows take no screenshots']
    for name in EXPECTED:
        if name not in found:
            print(f'{name:26} MISSING')
            bad.append(f'{name}: no screenshot')
            continue
        share = ink(found[name])
        verdict = 'ok' if share >= FLOOR else f'BELOW {FLOOR:.2f}'
        print(f'{name:26} {share:.3f} {verdict}')
        if share < FLOOR:
            bad.append(f'{name}: ink {share:.3f}, needs {FLOOR:.2f} (blank screen?)')
    for name, least in CHARTS.items():
        if name not in EXPECTED:
            bad.append(f'{name}: no flow takes it')
        elif name in found:
            n = colours(found[name])
            print(f'{name:26} {n} colours in the chart')
            if n < least:
                bad.append(f'{name}: {n} colours where the chart should be, needs {least}')
    if bad:
        print('FAILED: ' + '; '.join(bad))
        sys.exit(1)
    print('Every expected screen was drawn.')



def selftest():
    """A plain screen must be below the floor, and a screen of text, or text at only one end of it, above."""
    from PIL import ImageDraw
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        for name, tops, want in [('plain', [], False), ('text', range(60, 1800, 70), True), ('top', range(60, 400, 40), True), ('foot', range(1500, 1850, 40), True)]:
            im = Image.new('RGB', (900, 1950), (221, 226, 238))
            for y in tops:
                ImageDraw.Draw(im).rectangle((60, y, 700, y + 20), fill=(20, 30, 40))
            im.save(f'{t}/{name}.png')
            if (ink(f'{t}/{name}.png') >= FLOOR) != want:
                sys.exit(f'check_shots misjudged the sample "{name}"')
        bands = Image.new('RGB', (900, 1950))
        for x in range(900):
            bands.paste((x * 255 // 900, 90, 255 - x * 255 // 900), (x, 0, x + 1, 1950))
        bands.save(f'{t}/bands.png')
        if colours(f'{t}/plain.png') >= 6 or colours(f'{t}/bands.png') < 6:
            sys.exit('check_shots misjudged the chart samples')
    print('check_shots: self-test ok')


if __name__ == '__main__':
    selftest() if sys.argv[1:] == ['--selftest'] else main()
