// The phone's photo picker, resizer, printer and file picker each leave a copy in the app's cache. Each goes as soon as it
// has been read; anything left by the app being closed half way goes at the next start.
import { Directory, File, Paths } from 'expo-file-system';

export function dropTemp(uri: string, folder = false) {
  try { const f = folder ? new Directory(uri) : new File(uri); if (f.exists) f.delete(); } catch (e) { console.warn('temporary copy', e); }
}

export function sweepTemp() {
  for (const name of ['ImagePicker', 'ImageManipulator', 'Print', 'DocumentPicker']) {
    try { const d = new Directory(Paths.cache, name); if (d.exists) for (const f of d.list()) dropTemp(f.uri, f instanceof Directory); } catch (e) { console.warn('temp sweep', name, e); }
  }
}
