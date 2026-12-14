import type { TakeSource } from '@/components/song-analyser/pitchTrack'

import { autotune } from './autotune'
import { shiftPitch } from './pitchShift'

/* The pitch work that takes long enough to stall the page on a long take */
export type PitchJob =
  | { kind: 'shift'; source: TakeSource; semitones: number }
  | { kind: 'autotune'; source: TakeSource; trackSource: TakeSource }

/* Runs in the pitch worker, or on the page where no worker can start */
export function runPitchJob(job: PitchJob): Float32Array {
  if (job.kind === 'shift') {
    return shiftPitch(job.source.samples, job.source.sampleRate, job.semitones)
  }

  return autotune(job.source, job.trackSource)
}
