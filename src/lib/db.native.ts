// Phone storage: SQLite in Library/Application Support, part of the phone's own backup and never purged by iOS.
// Nothing leaves the phone. Every saved thing is one row: its kind, its id and its JSON.
import * as SQLite from 'expo-sqlite';

import { checkData, type Data } from './model';
import { dirUri, support } from './paths.native';

export type Kind = 'pattern' | 'done' | 'setting';
const LIST = { pattern: 'patterns', done: 'done', setting: 'settings' } as const;

// Opened on the first read, not when this file loads: an open or upgrade that fails reaches the store's guarded read,
// which shows "couldn't open your patterns" and refuses saves, instead of crashing the app at launch.
let handle: SQLite.SQLiteDatabase | null = null;
function open(): SQLite.SQLiteDatabase {
  if (handle) return handle;
  const dir = support();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const d = SQLite.openDatabaseSync('stitchgrain.db', undefined, dirUri(dir));
  d.execSync('PRAGMA secure_delete = ON'); // what is deleted is overwritten in the file, not only unlisted
  const v = d.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  for (let i = v; i < MIGRATIONS.length; i++) {
    d.withTransactionSync(() => {
      d.execSync(MIGRATIONS[i]);
      d.execSync(`PRAGMA user_version = ${i + 1}`);
    });
  }
  handle = d; // kept only once fully upgraded, so Try again opens and upgrades afresh
  return d;
}

// Each step runs once, in order; never edit an old step, add a new one.
const MIGRATIONS = [
  `CREATE TABLE item (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, id));`,
];

// One transaction for a whole change (a pattern and its progress together), so a failure or the app being closed halfway
// can't leave half of it behind. Steps inside share it.
let depth = 0;
function tx(f: () => void) {
  if (depth) { f(); return; }
  const d = open();
  depth++;
  try { d.withTransactionSync(f); } finally { depth--; }
}
export const batch = tx;

let problem = 0;
/** Damaged rows that couldn't be set aside (a full phone): still in their place, and still missing from a backup. */
let stuck: { kind: string; id: string; json: string }[] = [];
let missingMarks: string[] = [];
/** How many stored rows couldn't be read when the app started (0 when all is well). */
export const loadProblem = () => problem;

export function loadAll(): Data {
  const d = open();
  const raw: Record<string, Record<string, unknown>> = { patterns: {}, done: {}, settings: {} };
  const damaged: typeof stuck = [];
  const from = new Map<string, (typeof stuck)[number]>();
  for (const r of d.getAllSync<{ kind: string; id: string; json: string }>("SELECT kind, id, json FROM item WHERE kind NOT LIKE 'bad:%'")) {
    const list = Object.hasOwn(LIST, r.kind) ? LIST[r.kind as Kind] : null;
    try { if (!list) throw new Error('unknown kind'); from.set(`${list}:${r.id}`, r); raw[list][r.id] = JSON.parse(r.json); } catch { damaged.push(r); }
  }
  // Checked together: progress only makes sense beside its pattern.
  const { data, bad } = checkData(raw);
  const gone: string[] = []; // patterns whose progress row is not there at all
  for (const b of bad) { const r = from.get(`${b.list}:${b.id}`); if (!r) gone.push(b.id); else if (!damaged.includes(r)) damaged.push(r); }
  // Marks set aside at an earlier start were reported then; only marks that vanished are news now.
  const known = new Set(d.getAllSync<{ was: string }>(`SELECT ${WAS} AS was FROM item b WHERE b.kind = 'bad:done'`).map(r => r.was));
  problem = damaged.length + gone.filter(id => !known.has(id)).length;
  // Keep the omission in the same set as damaged marks. An empty replacement alone would hide it at backup.
  missingMarks = [];
  try {
    if (gone.length) tx(() => gone.forEach(id => {
      if (!known.has(id)) d.runSync("INSERT INTO item (kind, id, json) VALUES ('bad:done', ?, 'null')", id);
      put('done', id, data.done[id]);
    }));
  } catch (e) { console.warn('empty progress', e); missingMarks = gone; }
  stuck = [];
  // Each damaged copy gets a name of its own, so a second one never replaces the first (43eg).
  // Set aside once, still in the file: the notice is shown this time and not at every launch after it (43ec).
  if (damaged.length) {
    try { tx(() => damaged.forEach(r => d.runSync("UPDATE item SET kind = ?, id = id || '~' || hex(randomblob(6)) WHERE kind = ? AND id = ?", `bad:${r.kind}`, r.kind, r.id))); }
    catch (e) { console.warn('setting damaged rows aside', e); stuck = damaged; }
  }
  return data;
}

/** The item a set-aside row was: its id before the "~". */
const WAS = "substr(b.id, 1, instr(b.id || '~', '~') - 1)";

/** Damaged rows still set aside, less any saved again since: what a backup would leave out, at any start. The empty
 * progress loadAll writes is not "saved again": marks count as back only once a stitch is marked. */
export function setAside() {
  const d = open(), lost = new Set<string>(); // each item once, however many damaged copies of it there are
  // A full phone may have refused the replacement and its marker.
  for (const id of missingMarks) {
    if (d.getFirstSync("SELECT id FROM item WHERE kind = 'pattern' AND id = ? EXCEPT SELECT id FROM item WHERE kind = 'done'", id)) lost.add(`bad:done ${id}`);
  }
  for (const r of stuck) if (d.getFirstSync<{ json: string }>('SELECT json FROM item WHERE kind = ? AND id = ?', r.kind, r.id)?.json === r.json) lost.add(`bad:${r.kind} ${r.id}`);
  for (const r of d.getAllSync<{ was: string }>(`SELECT b.kind || ' ' || ${WAS} AS was FROM item b WHERE b.kind LIKE 'bad:%'
    AND NOT EXISTS (SELECT 1 FROM item g WHERE 'bad:' || g.kind = b.kind AND g.id = ${WAS}
      AND (g.kind != 'done' OR trim(g.json, '"0') != ''))`)) lost.add(r.was);
  return lost.size;
}

export function put(kind: Kind, id: string, value: unknown) {
  open().runSync('INSERT OR REPLACE INTO item (kind, id, json) VALUES (?, ?, ?)', kind, id, JSON.stringify(value));
}

export function remove(kind: Kind, id: string) {
  open().runSync(`DELETE FROM item AS b WHERE (b.kind = ? AND b.id = ?) OR (b.kind = ? AND ${WAS} = ?)`, kind, id, `bad:${kind}`, id);
}

/** Replaces everything in one step (restoring a backup, or deleting everything). */
export function replaceAll(next: Data) {
  const d = open();
  tx(() => {
    d.runSync('DELETE FROM item');
    Object.entries(next.patterns).forEach(([k, v]) => put('pattern', k, v));
    Object.entries(next.done).forEach(([k, v]) => put('done', k, v));
    Object.entries(next.settings).forEach(([k, v]) => put('setting', k, v));
  });
  problem = 0;
}
