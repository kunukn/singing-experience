import { describe, expect, test } from 'vitest'
import {
  degreeToSemitone,
  TRAINING_IDS,
  TRAINING_SONGS,
} from './singTheKeysTraining'

const offsetsOf = (id: (typeof TRAINING_IDS)[number]) =>
  TRAINING_SONGS[id].notes.map((note) => note.midiOffset)

describe('singTheKeysTraining', () => {
  test.each([
    { degree: 0, semitones: 0 },
    { degree: 2, semitones: 4 },
    { degree: 3, semitones: 5 },
    { degree: 6, semitones: 11 },
    { degree: 7, semitones: 12 },
  ])('degree $degree is $semitones semitones up', ({ degree, semitones }) => {
    expect(degreeToSemitone(degree)).toBe(semitones)
  })

  /* A drill moves up and back down one octave of the major scale */
  test.each(TRAINING_IDS)('%s spans do to high do', (id) => {
    const offsets = offsetsOf(id)

    expect(Math.min(...offsets)).toBe(0)
    expect(Math.max(...offsets)).toBe(12)
  })

  test.each(TRAINING_IDS)('%s starts and ends on do', (id) => {
    const offsets = offsetsOf(id)

    expect(offsets[0] % 12).toBe(0)
    expect(offsets.at(-1)! % 12).toBe(0)
  })

  /* Do-mi is a major third, re-fa a minor one: the motif keeps its steps in
   * the scale, not its size in semitones */
  test('scale in thirds climbs do-mi re-fa and lands on do', () => {
    const offsets = offsetsOf('scaleThirds')

    expect(offsets.slice(0, 4)).toEqual([0, 4, 2, 5])
    expect(offsets.at(-1)).toBe(0)
  })

  test('intervals from do return to do after each note', () => {
    expect(offsetsOf('tonicIntervals')).toEqual([
      0, 2, 0, 0, 4, 0, 0, 5, 0, 0, 7, 0, 0, 9, 0, 0, 11, 0, 0, 12, 0,
    ])
  })

  /* The last note stops at the end of its bar instead of being held on */
  test.each(TRAINING_IDS)(
    '%s ends at the bar line after its last note',
    (id) => {
      const { notes, meter } = TRAINING_SONGS[id]
      const barBeats = meter.pulseBeats * meter.pulsesPerBar
      const beatsBeforeLast = notes
        .slice(0, -1)
        .reduce((sum, note) => sum + note.beats, 0)
      const lastNoteStartsInBar = beatsBeforeLast % barBeats

      expect(lastNoteStartsInBar + notes.at(-1)!.beats).toBe(barBeats)
    },
  )
})
