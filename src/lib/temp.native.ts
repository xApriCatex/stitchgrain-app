// The phone's picker and resizer each leave a copy of the photo in the app's cache. Both go as soon as they have been
// read; anything left by the app being closed half way goes at the next start.
import { Directory, File, Paths } from 'expo-file-system';

export function dropTemp(uri: string) {
  try { const f = new File(uri); if (f.exists) f.delete(); } catch (e) { console.warn('photo copy', e); }
}

export function sweepPhotos() {
  for (const name of ['ImagePicker', 'ImageManipulator']) {
    try { const d = new Directory(Paths.cache, name); if (d.exists) d.delete(); } catch (e) { console.warn('photo sweep', name, e); }
  }
}
