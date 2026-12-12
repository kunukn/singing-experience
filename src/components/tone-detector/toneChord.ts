import { chordSymbol, detectChords } from '@/utils/chordDetection'

/*
 * The chord the sounding tones spell — "C", "Am7", "C/E" — or null.
 *
 * Only an exact match is named. The Chord & Scale Detector collects notes over
 * time and may suggest the chord they are heading for, but here the tones are
 * one moment's snapshot: a note that isn't sounding isn't part of the chord.
 *
 * Every tone weighs the same (durationMs 1): the root is decided by which note
 * is lowest, the way a chord is read from the bass up.
 */
export function chordNameOf(midiNotes: readonly number[]): string | null {
  const lowestFirst = [...midiNotes].sort((a, b) => a - b)
  const detection = detectChords(
    lowestFirst.map((midi) => ({ midi, durationMs: 1 })),
  )
  if (!detection.hasEnoughNotes) return null

  const [family] = detection.families
  if (!family || family.missingPitchClasses.length > 0) return null

  const [best] = family.candidates

  return chordSymbol(best.root, best.type, detection.bass)
}
