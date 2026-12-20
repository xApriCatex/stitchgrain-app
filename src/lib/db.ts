// Browser preview storage (design review on the PC). The phone uses db.native.ts (SQLite) instead.
import { blank, checkData, type Data } from './model';

export type Kind = 'pattern' | 'done' | 'setting';

const KEY = 'stitchgrain.v1';
export const RESCUE_KEY = 'stitchgrain.v1.unreadable';
const LIST = { pattern: 'patterns', done: 'done', setting: 'settings' } as const;

const ASIDE_KEY = 'stitchgrain.v1.aside';
/** Damaged items set aside so far: what a backup would leave out. */
export const setAside = () => Number(storage()?.getItem(ASIDE_KEY) ?? 0);
let problem = 0;
export const loadProblem = () => problem;

function storage(): Storage | undefined {
  try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
}

function read(): Data {
  const raw = storage()?.getItem(KEY);
  if (!raw) return blank();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
  const { data, bad } = !parsed || typeof parsed !== 'object' ? { data: blank(), bad: [null] } : checkData(parsed);
  if (bad.length) {
    problem = Math.max(problem, bad.length);
    try { if (!storage()?.getItem(RESCUE_KEY)) storage()?.setItem(RESCUE_KEY, raw); storage()?.setItem(ASIDE_KEY, String(setAside() + bad.length)); write(data); } catch { /* nowhere to keep it */ }
  }
  return data;
}

function write(d: Data) {
  storage()?.setItem(KEY, JSON.stringify(d)); // a private window has no storage: the preview forgets on reload
}

// A batch reads once and writes once, so a failure halfway leaves the saved copy as it was.
let pending: Data | null = null;
export function batch(f: () => void) {
  if (pending) { f(); return; }
  pending = read();
  try { f(); write(pending); } finally { pending = null; }
}

export const loadAll = (): Data => read();

export function put(kind: Kind, id: string, value: unknown) {
  batch(() => { (pending![LIST[kind]] as Record<string, unknown>)[id] = value; });
}

export function remove(kind: Kind, id: string) {
  batch(() => { delete (pending![LIST[kind]] as Record<string, unknown>)[id]; });
}

export function replaceAll(next: Data) {
  batch(() => { Object.assign(pending!, JSON.parse(JSON.stringify(next))); });
  problem = 0;
  storage()?.removeItem(ASIDE_KEY);
}
