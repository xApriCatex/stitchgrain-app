// Makes the chart away from the screen's own thread, so buttons and scrolling stay alive while it works.
import { Platform } from 'react-native';
import { createWorkletRuntime, runOnRuntimeAsync, type WorkletRuntime } from 'react-native-worklets';

import { makeChart, type Picture } from './chart';
import { DMC } from './dmc';

/** The pixels and the stitches cross between the threads as blocks of memory: as plain lists they were near a million separate values. */
export type Made = { w: number; h: number; cells: Int16Array; codes: string[]; light: number; busy: number };
type Job = { w: number; h: number; rgb: Uint8Array | Uint8ClampedArray; wide: number; most: number; mask: Uint8Array | null };

function run(job: Job, threads: typeof DMC): Made {
  'worklet';
  const c = makeChart({ w: job.w, h: job.h, rgb: job.rgb }, threads, { wide: job.wide, most: job.most, mask: job.mask ?? undefined });
  return { w: c.w, h: c.h, cells: c.cells, codes: c.threads.map((i) => threads[i].code), light: c.light, busy: c.busy };
}

let room: WorkletRuntime | null = null;

export async function chartOf(p: Picture, wide: number, most: number, mask?: Uint8Array): Promise<Made> {
  const job: Job = { w: p.w, h: p.h, rgb: p.rgb, wide, most, mask: mask ?? null };
  if (Platform.OS === 'web' || process.env.NODE_ENV === 'test') {
    await new Promise((r) => setTimeout(r, 30)); // the browser preview has no second thread: let "Working…" show first
    return run(job, DMC);
  }
  room ??= createWorkletRuntime({ name: 'stitchgrain-chart' });
  return runOnRuntimeAsync(room, run, job, DMC);
}

/** Dark or crowded photos make muddy charts; the person hears it before spending weeks on one. */
export function tip(m: Pick<Made, 'light' | 'busy' | 'w'>): string | null {
  if (m.light < 33) return 'This photo is dark, so the chart may look muddy. A brighter photo usually stitches better.';
  if (m.busy > 0.55) return m.w < 160 ? 'This photo is full of small detail. A larger chart, or a closer crop, will keep more of it.' : 'This photo is full of small detail. A closer crop will keep more of it.';
  return null;
}
