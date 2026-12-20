// A file with every pattern and its progress, for a new phone. Restoring replaces what is here, after a yes.
import { checkData, type Data } from './model';

export const BACKUP_KIND = 'stitchgrain-patterns';
export const backupName = (todayIso: string) => `stitchgrain-${todayIso}.json`;
export const makeBackup = (d: Data, now = Date.now()) => JSON.stringify({ kind: BACKUP_KIND, version: 1, savedAt: now, ...d });

const NOT_A_BACKUP = "This file isn't a Stitchgrain backup. Choose the file Stitchgrain saved, named like stitchgrain-2027-01-15.json.";

/** Reads a backup, checked whole: a damaged file is refused, never half restored. Nothing is saved here. */
export function readBackup(text: string): { next: Data; patterns: number } {
  let b: Record<string, unknown>;
  try { b = JSON.parse(text); } catch { throw new Error(NOT_A_BACKUP); }
  if (!b || typeof b !== 'object' || b.kind !== BACKUP_KIND || !Number.isInteger(b.version) || (b.version as number) < 1) throw new Error(NOT_A_BACKUP);
  if ((b.version as number) > 1) throw new Error('This backup was made by a newer Stitchgrain. Update Stitchgrain from the App Store, then restore it again.');
  for (const k of ['patterns', 'done', 'settings']) if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) throw new Error(NOT_A_BACKUP);
  const { data, bad } = checkData(b);
  const lost = Object.keys(b.patterns as object).filter((id) => !Object.hasOwn(b.done as object, id)).length;
  const n = bad.length + lost;
  if (n) throw new Error(`This backup is damaged: ${n} ${n === 1 ? 'entry' : 'entries'} in it can't be read. Nothing was changed.`);
  return { next: { ...data, settings: { ...data.settings, onboarded: true } }, patterns: Object.keys(data.patterns).length };
}
