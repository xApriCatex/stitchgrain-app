"""The backup file behind the open share sheet: one file, whole, with the pattern and marks the database holds.

    python3 check_backup.py <the app's shares folder> <stitchgrain.db>
"""
import json
import sqlite3
import sys
from pathlib import Path


def rows(db):
    got = {}
    for kind, i, text in sqlite3.connect(f'file:{db}?mode=ro', uri=True).execute("select kind, id, json from item where kind in ('pattern', 'done')"):
        got.setdefault(kind, {})[i] = json.loads(text)
    return got


def holds(value, wanted):
    """True when `wanted` sits somewhere inside the backup."""
    if value == wanted:
        return True
    return any(holds(v, wanted) for v in (value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()))


def main():
    files = sorted(p for p in Path(sys.argv[1]).rglob('*') if p.is_file())
    if len(files) != 1:
        sys.exit(f'FAILED: {len(files)} backup files behind the share sheet, needed 1')
    backup, saved = json.loads(files[0].read_text(encoding='utf-8')), rows(sys.argv[2])
    if not saved.get('pattern') or not saved.get('done'):
        sys.exit('FAILED: the database holds no pattern to compare the backup with')
    for kind, items in saved.items():
        for i, value in items.items():
            if not holds(backup, value):
                sys.exit(f'FAILED: the backup lacks the {kind} {i} as it is stored')
    print(f'Backup: {files[0].name} holds the pattern and its marks exactly (ok)')


if __name__ == '__main__':
    main()
