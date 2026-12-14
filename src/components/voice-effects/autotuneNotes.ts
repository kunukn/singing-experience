import type { MapNote } from '@/components/song-analyser/melodyMapGeometry'
import {
  frameTimeMs,
  type PitchTrack,
} from '@/components/song-analyser/pitchTrack'

import type { RetuneTargets } from './autotune'

/* The note nearest what was sung under an autotune note, and how far off it:
 * sung 58¢ sharp of A♯3 is nearer B3, 42¢ flat. Autotune keeps a note on its
 * target past the halfway point, so the two can differ. */
export function findSungNote({ midi, centsFromGrid }: MapNote): {
  midi: number
  cents: number
} {
  const sungMidi = midi + centsFromGrid / 100
  const nearestMidi = Math.round(sungMidi)

  return { midi: nearestMidi, cents: (sungMidi - nearestMidi) * 100 }
}

/*
 * The notes autotune moves the singer to, for the notes map: each run of sung
 * frames on one target is a note. Its cents say how far the singer was from
 * it on average, so the block's colour shows which way autotune pulled.
 */
export function buildAutotuneNotes(
  track: PitchTrack,
  { sungMidi, targetMidi }: RetuneTargets,
): MapNote[] {
  const notes: MapNote[] = []
  /* A frame stands for the hop around its centre */
  const halfHopMs = track.hopMs / 2
  let firstFrame = -1
  let centsSum = 0

  function endRun(lastFrame: number) {
    if (firstFrame < 0) return

    const frameCount = lastFrame - firstFrame + 1
    notes.push({
      midi: targetMidi[firstFrame],
      startMs: frameTimeMs(track, firstFrame) - halfHopMs,
      endMs: frameTimeMs(track, lastFrame) + halfHopMs,
      centsFromGrid: centsSum / frameCount,
    })
    firstFrame = -1
    centsSum = 0
  }

  for (let frame = 0; frame < targetMidi.length; frame++) {
    const target = targetMidi[frame]
    if (Number.isNaN(target)) {
      endRun(frame - 1)
      continue
    }

    if (firstFrame >= 0 && target !== targetMidi[firstFrame]) endRun(frame - 1)
    if (firstFrame < 0) firstFrame = frame
    centsSum += (sungMidi[frame] - target) * 100
  }
  endRun(targetMidi.length - 1)

  return notes
}
