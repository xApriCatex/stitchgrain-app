// Settings: backup (free both ways), Pro, privacy.
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useRef } from 'react';

import { attempt } from '@/components/attempt';
import { confirm, notify } from '@/components/confirm';
import { Body, Group, H2, Muted, Row, Screen } from '@/components/ui';
import { backupName, makeBackup, readBackup } from '@/lib/backup';
import { today } from '@/lib/dates';
import { usePro } from '@/lib/pro';
import { pickText, shareText } from '@/lib/share';
import { getData, leftOut, READ_FAILED, replaceAll, retryRead, setFlash, unreadable } from '@/lib/store';
import { AppError, errorWords } from '@/lib/error-words';

const many = (n: number) => `${n} ${n === 1 ? 'pattern' : 'patterns'}`;

export default function Settings() {
  const { pro } = usePro();
  const saving = useRef(0), asked = useRef(0); // the number of the save that is running (0: none); only it may end itself
  const save = async () => {
    if (saving.current) return;
    const mine = saving.current = ++asked.current;
    const free = () => { if (saving.current === mine) saving.current = 0; };
    try { await saveOnce(free); } finally { free(); }
  };
  const saveOnce = async (free: () => void) => {
    // Patterns that couldn't be read is never saved as a backup: it would be an empty file that later restores over the real one.
    if (unreadable() && !retryRead()) { notify("Couldn't save the backup", READ_FAILED); return; }
    try {
      const lost = leftOut();
      if (lost && !(await confirm('Save without them?', `${lost === 1 ? 'One saved item' : `${lost} saved items`} couldn't be read when Stitchgrain opened, so ${lost === 1 ? 'it' : 'they'} won't be in this backup.`, 'Save the rest'))) return;
      const d = getData();
      const text = makeBackup(d);
      // Read back as Restore would, so a backup that couldn't be restored is never handed over.
      if (readBackup(text).patterns !== Object.keys(d.patterns).length) throw new AppError('The backup came out incomplete. Try again.');
      await shareText(text, backupName(today()), 'application/json', undefined, undefined, free); // the sheet is up: it covers this page, and one that never answers cannot lock it
    }
    catch (e) { notify("Couldn't save the backup", errorWords(e)); }
  };
  const restore = async () => {
    try {
      const text = await pickText();
      if (text === null) return;
      const r = readBackup(text);
      const ok = await confirm('Replace your patterns?',
        `The backup has ${many(r.patterns)}. It replaces everything here now (${many(Object.keys(getData().patterns).length)}).`, 'Restore');
      if (ok && attempt(() => replaceAll(r.next), "Couldn't restore")) setFlash(`Restored ${many(r.patterns)}.`);
    } catch (e) { notify("Couldn't restore", errorWords(e)); }
  };
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <H2>Backup</H2>
      <Group>
        <Row label="Save a backup" onPress={() => { void save(); }} hint="A file with every pattern and its stitched marks" />
        <Row label="Restore from a backup" onPress={() => { void restore(); }} hint="Replaces what is on this phone with what is in the file" />
      </Group>
      <Muted>Keep a backup in Files or iCloud Drive for a new phone. Backup and restore are free.</Muted>
      <Group>
        <Row label="Stitchgrain Pro" value={pro ? 'On ›' : '›'} onPress={() => router.push('/pro')} />
        <Row label="Privacy policy" onPress={() => router.push('/privacy')} />
      </Group>
      <Body>Stitchgrain has no account, no adverts and no tracking. Your patterns are kept on this phone and in its own backup; your photos are not kept.</Body>
      <Muted>Version {Constants.expoConfig?.version ?? '1.0'}</Muted>
    </Screen>
  );
}
