// The patterns in memory, mirrored to storage on every change. Screens read them with useData() and refresh by themselves.
// Petalday's store: a read that fails never lets an empty stand-in save over the real patterns.
import { useSyncExternalStore } from 'react';

import * as db from './db';
import { blank, type Data, FREE_PATTERNS, mark, noneDone, okId, type Pattern, type Settings, swap, tidyName } from './model';
import { isPro, NEEDS_PRO } from './pro';
import { AppError } from './error-words';

export const SAVE_FAILED = "Couldn't save: there may be no room left on this phone. Nothing was changed. Free up some space and try again.";
export const READ_FAILED = "Stitchgrain couldn't open your patterns, so it isn't saving anything in case that overwrites them. Close Stitchgrain fully and open it again.";
export const READ_BACK = 'Your patterns are back. Nothing was changed; please do that again.';

export const CANT_OPEN = 'Nothing is being saved over them. Try again, or close Stitchgrain fully and open it again.';

let readFailed = false;

function store<T>(step: () => T): T {
  // This change was made on the empty stand-in, so it is refused even when the patterns come back now.
  if (readFailed) throw new AppError(retryRead() ? READ_BACK : READ_FAILED);
  try { return step(); } catch (e) { console.warn('storage', e); throw new AppError(SAVE_FAILED); }
}

function firstRead(): Data {
  try { return db.loadAll(); } catch (e) { console.warn('storage read', e); readFailed = true; return blank(); }
}
let data: Data = firstRead();
const listeners = new Set<() => void>();

export function retryRead(): boolean {
  if (!readFailed) return true;
  try { data = db.loadAll(); } catch { return false; }
  readFailed = false;
  setNotice({ readFailed: false, problem: db.loadProblem() });
  listeners.forEach(l => l());
  return true;
}

function commit(next: Partial<Data>) {
  data = { ...data, ...next };
  listeners.forEach(l => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export const onChange = (l: () => void) => subscribe(l);
export const useData = (): Data => useSyncExternalStore(subscribe, () => data, () => data);
export const getData = (): Data => data;
/** True while the saved patterns could not be read. */
export const unreadable = () => readFailed; // for taps; a page being drawn reads useNotices().readFailed, which redraws it

type Notice = { flash: { text: string; at: number } | null; problem: number; readFailed: boolean };
let notice: Notice = { flash: null, problem: readFailed ? 0 : db.loadProblem(), readFailed };
function setNotice(n: Partial<Notice>) { notice = { ...notice, ...n }; }
export const useNotices = (): Notice => useSyncExternalStore(subscribe, () => notice, () => notice);
export function dismissProblem() { setNotice({ problem: 0 }); commit({}); }
export function setFlash(text: string) { setNotice({ flash: { text, at: performance.now() } }); commit({}); }

/** How many saved items a backup would leave out because they couldn't be read, now or at an earlier start. */
export function leftOut() {
  const lost = db.setAside();
  if (lost && !Object.keys(data.patterns).length) throw new AppError('No patterns could be read, so there is nothing to back up.');
  return lost;
}

export const GONE = 'That pattern is no longer on this phone.';
function need(id: string): Pattern {
  const p = okId(id) && Object.hasOwn(data.patterns, id) ? data.patterns[id] : undefined;
  if (!p) throw new AppError(GONE);
  return p;
}

/** Newest first. */
export const listed = (d: Data): Pattern[] => Object.values(d.patterns).sort((a, b) => (a.made < b.made ? 1 : a.made > b.made ? -1 : a.id < b.id ? 1 : -1));
export const canKeepMore = (d: Data, pro: boolean) => pro || Object.keys(d.patterns).length < FREE_PATTERNS;

export function addPattern(p: Pattern) {
  if (data.patterns[p.id]) return; // a double tap
  if (!canKeepMore(data, isPro())) throw new AppError(NEEDS_PRO.more);
  const none = noneDone(p);
  store(() => db.batch(() => { db.put('pattern', p.id, p); db.put('done', p.id, none); }));
  commit({ patterns: { ...data.patterns, [p.id]: p }, done: { ...data.done, [p.id]: none } });
}

function change(p: Pattern) {
  store(() => db.put('pattern', p.id, p));
  commit({ patterns: { ...data.patterns, [p.id]: p } });
}

export function rename(id: string, name: string) {
  const p = need(id), n = tidyName(name);
  if (!n) throw new AppError('Give the pattern a name.');
  if (n !== p.name) change({ ...p, name: n });
}
export function setCount(id: string, count: number) { const p = need(id); if (p.count !== count) change({ ...p, count }); }
export function swapThread(id: string, place: number, code: string) { const p = need(id), n = swap(p, place, code); if (n !== p) change(n); }

export function markStitches(id: string, at: number[], on: boolean) {
  const p = need(id), next = mark(p, data.done[id], at, on);
  if (next === data.done[id]) return;
  store(() => db.put('done', id, next));
  commit({ done: { ...data.done, [id]: next } });
}

export function removePattern(id: string) {
  need(id);
  store(() => db.batch(() => { db.remove('pattern', id); db.remove('done', id); }));
  const patterns = { ...data.patterns }, done = { ...data.done };
  delete patterns[id]; delete done[id];
  commit({ patterns, done });
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  if (Object.is(data.settings[key], value)) return;
  store(() => db.put('setting', key, value));
  commit({ settings: { ...data.settings, [key]: value } });
}

let eras = 0;
/** Goes up when a restore replaces everything, so a screen still open on the old patterns starts afresh. */
export const useEra = () => useSyncExternalStore(subscribe, () => eras, () => eras);

/** Restoring a backup: everything replaced in one step. Patterns past the free one are kept and stay usable. */
export function replaceAll(from: Data) {
  const { rateAsked } = data.settings; // about this phone, not about the patterns: a restore leaves it as it is
  const next: Data = { ...from, settings: { onboarded: from.settings.onboarded, ...(rateAsked === undefined ? null : { rateAsked }) } };
  store(() => db.replaceAll(next));
  eras++;
  setNotice({ problem: 0 }); // what could not be read has been replaced
  commit(next);
}
