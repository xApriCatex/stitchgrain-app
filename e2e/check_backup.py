"""The backup file behind the open share sheet: one file, whole, with the pattern and marks the database holds.

    python3 check_backup.py <the app's shares folder> <stitchgrain.db>
    python3 check_backup.py --selftest
"""
import json
import sqlite3
import sys
import tempfile
from pathlib import Path


def rows(db):
    got = {}
    c = sqlite3.connect(Path(db).resolve().as_uri() + '?mode=ro', uri=True)
    for kind, i, text in c.execute("select kind, id, json from item where kind in ('pattern', 'done')"):
        got.setdefault(kind, {})[i] = json.loads(text)
    c.close()
    return got


def check(shares, db):
    files = sorted(p for p in Path(shares).rglob('*') if p.is_file())
    if len(files) != 1:
        sys.exit(f'FAILED: {len(files)} backup files behind the share sheet, needed 1')
    backup, saved = json.loads(files[0].read_text(encoding='utf-8')), rows(db)
    if not saved.get('pattern') or not saved.get('done'):
        sys.exit('FAILED: the database holds no pattern to compare the backup with')
    # The same things readBackup in src/lib/backup.ts asks for, so a file the app would refuse fails here too.
    if backup.get('kind') != 'stitchgrain-patterns' or backup.get('version') != 1 or not isinstance(backup.get('settings'), dict):
        sys.exit(f"FAILED: not a Stitchgrain backup (kind {backup.get('kind')}, version {backup.get('version')})")
    if backup.get('patterns') != saved['pattern']:
        sys.exit('FAILED: the patterns in the backup are not the stored ones, each under its own id')
    if backup.get('done') != saved['done'] or set(saved['done']) != set(saved['pattern']):
        sys.exit('FAILED: the marks in the backup are not the stored ones, each under its pattern')
    print(f'Backup: {files[0].name} holds the pattern and its marks exactly (ok)')



def selftest():
    good = {'kind': 'stitchgrain-patterns', 'version': 1, 'settings': {}, 'patterns': {'a1': {'id': 'a1', 'cells': 'AB'}}, 'done': {'a1': '02'}}
    bad = [{'kind': 'other'}, {'version': 2}, {'settings': None}, {'patterns': {}}, {'patterns': {'b2': {'id': 'a1', 'cells': 'AB'}}},
           {'patterns': {'a1': {'id': 'a1', 'cells': 'AA'}}}, {'done': {}}, {'done': {'a1': '00'}}, {'done': {'b2': '02'}}]
    for n, change in enumerate([{}] + bad):
        with tempfile.TemporaryDirectory() as t:
            (Path(t) / 's').mkdir()
            (Path(t) / 's' / 'b.json').write_text(json.dumps({**good, **change}), encoding='utf-8')
            c = sqlite3.connect(f'{t}/x.db')
            c.execute('create table item (kind, id, json)')
            c.execute("insert into item values ('pattern', 'a1', ?), ('done', 'a1', ?)", (json.dumps(good['patterns']['a1']), '"02"'))
            c.commit()
            c.close()
            try:
                check(f'{t}/s', f'{t}/x.db')
                ok = True
            except SystemExit:
                ok = False
        if ok != (n == 0):
            sys.exit(f'check_backup misjudged sample {n}: {change}')
    print('check_backup: self-test ok')


if __name__ == '__main__':
    selftest() if sys.argv[1:] == ['--selftest'] else check(sys.argv[1], sys.argv[2])
