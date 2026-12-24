import { notify } from '@/components/confirm';
import { errorWords } from '@/lib/error-words';
import { noteTrouble } from '@/lib/rate';

/** Runs a change to the records; if it couldn't be saved, says so in plain words and returns false (the screen stays as it was). */
export function attempt(step: () => void, title = "Couldn't save"): boolean {
  try {
    step();
    return true;
  } catch (e) {
    noteTrouble(); // nobody is asked for a rating right after this
    notify(title, errorWords(e));
    return false;
  }
}
