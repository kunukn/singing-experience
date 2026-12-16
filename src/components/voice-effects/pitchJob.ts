import type {
  PitchTrack,
  TakeSource,
} from '@/components/song-analyser/pitchTrack'

import { findPitchTrack, retune, type RetuneOptions } from './autotune'
import { shiftPitch, type SemitoneCurve } from './pitchShift'
import { stretchTime } from './timeStretch'

/* The pitch work that takes long enough to stall the page on a long take */
export type PitchJob =
  | { kind: 'shift'; source: TakeSource; shift: number | SemitoneCurve }
  /* `speed` as a fraction: 0.5 is half speed */
  | { kind: 'stretch'; source: TakeSource; speed: number }
  | { kind: 'track'; trackSource: TakeSource }
  | {
      kind: 'retune'
      source: TakeSource
      track: PitchTrack
      options: RetuneOptions
    }

/* A track for a 'track' job, the new samples for every other */
export type PitchJobResult = Float32Array | PitchTrack

/* Runs in the pitch worker, or on the page where no worker can start */
export function runPitchJob(job: PitchJob): PitchJobResult {
  switch (job.kind) {
    case 'shift':
      return shiftPitch(job.source.samples, job.source.sampleRate, job.shift)
    case 'stretch':
      return stretchTime(job.source.samples, job.source.sampleRate, job.speed)
    case 'track':
      return findPitchTrack(job.trackSource)
    case 'retune':
      return retune(job.source, job.track, job.options)
  }
}

/* The buffers a result holds, to hand over instead of copy */
export function transferablesOf(result: PitchJobResult): Transferable[] {
  if (result instanceof Float32Array) return [result.buffer]

  return [result.hz.buffer, result.clarity.buffer, result.rmsDb.buffer]
}
