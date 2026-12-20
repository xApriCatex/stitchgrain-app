"""Whose fault was a failed flow, and may it run again?  (APP-CHECKLIST 43fl, 43gd, 43gv)

    python3 retry_rule.py try=1 earlier_failure=0 crashed=no booted=yes driver_died=no never_started=no blank=no drew_nothing=no untouched=no
    python3 retry_rule.py --selftest

Prints one word. "again": the robot's own tool died before this flow had touched the app, so the same flow runs once more.
"rerun": the simulated phone or the tool died later, so only a whole new run from a wiped phone can tell. "fail": the app's.
"""
import sys


def verdict(f):
    yes = lambda k: f[k] == 'yes'
    if yes('crashed') or f['earlier_failure'] != '0':
        return 'fail'  # a crash, or a real failure earlier in this run, is never hidden by starting again
    if not yes('booted'):
        return 'rerun'
    if yes('blank') and yes('drew_nothing') and not yes('driver_died'):
        return 'fail'  # the tool saw nothing because the screen really was empty
    if not (yes('driver_died') or yes('never_started') or yes('blank')):
        return 'fail'
    return 'again' if f['try'] == '1' and (yes('never_started') or yes('untouched')) else 'rerun'


BASE = {'try': '1', 'earlier_failure': '0', 'crashed': 'no', 'booted': 'yes', 'driver_died': 'no', 'never_started': 'no', 'blank': 'no', 'drew_nothing': 'no', 'untouched': 'no'}
CASES = [
    ({}, 'fail'),  # a check failed and nothing died
    ({'untouched': 'yes'}, 'fail'),  # the first check after launch failed, the tool alive: how an app that exits looks
    ({'driver_died': 'yes', 'untouched': 'yes'}, 'again'),
    ({'never_started': 'yes'}, 'again'),
    ({'blank': 'yes', 'untouched': 'yes'}, 'again'),
    ({'blank': 'yes', 'untouched': 'yes', 'try': '2'}, 'rerun'),
    ({'blank': 'yes', 'drew_nothing': 'yes', 'untouched': 'yes'}, 'fail'),
    ({'driver_died': 'yes'}, 'rerun'),  # it had already tapped something
    ({'booted': 'no'}, 'rerun'),
    ({'driver_died': 'yes', 'untouched': 'yes', 'crashed': 'yes'}, 'fail'),
    ({'booted': 'no', 'crashed': 'yes'}, 'fail'),
    ({'booted': 'no', 'earlier_failure': '1'}, 'fail'),
]


def main():
    if sys.argv[1:] == ['--selftest']:
        bad = [(c, want, verdict({**BASE, **c})) for c, want in CASES if verdict({**BASE, **c}) != want]
        for b in bad:
            print('retry_rule misjudged', b)
        return 1 if bad else 0
    f = dict(a.split('=', 1) for a in sys.argv[1:])
    if set(f) != set(BASE):
        print('fail')
        print('retry_rule: needs exactly', sorted(BASE), file=sys.stderr)
        return 0
    print(verdict(f))
    return 0


if __name__ == '__main__':
    sys.exit(main())
