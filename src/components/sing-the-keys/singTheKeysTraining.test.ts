import { describe, expect, test } from 'vitest'
import { SPEED_OPTIONS, type SongNote } from './singTheKeysSongs'
import {
  degreeToSemitone,
  PENTATONIC_SCALE,
  TRAINING_IDS,
  TRAINING_SONGS,
} from './singTheKeysTraining'

const offsetsOf = (id: (typeof TRAINING_IDS)[number]) =>
  TRAINING_SONGS[id].notes.map((note) => note.midiOffset)

/* Beats from a note's start to the next note's start */
const spanOf = (note: SongNote) => note.beats + (note.restAfterBeats ?? 0)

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

  /* The pentatonic scale skips fa and ti: its fourth degree is so */
  test.each([
    { degree: 3, semitones: 7 },
    { degree: 5, semitones: 12 },
  ])(
    'pentatonic degree $degree is $semitones semitones up',
    ({ degree, semitones }) => {
      expect(degreeToSemitone(degree, PENTATONIC_SCALE)).toBe(semitones)
    },
  )

  /* Lowest and highest note as semitones from do: the span decides how much
   * of a voice the drill needs */
  test('each drill spans the semitones its range labels assume', () => {
    const spans = [
      { id: 'pentatonicScale', lowest: 0, highest: 12 },
      { id: 'scaleThirds', lowest: 0, highest: 12 },
      { id: 'scaleGroupsOfThree', lowest: 0, highest: 12 },
      { id: 'tonicIntervals', lowest: 0, highest: 12 },
      { id: 'brokenChords', lowest: 0, highest: 12 },
      { id: 'majorMinor', lowest: 0, highest: 14 },
      { id: 'scaleFourths', lowest: 0, highest: 12 },
      { id: 'highDoIntervals', lowest: 0, highest: 12 },
      { id: 'chromaticToSo', lowest: 0, highest: 7 },
    ] as const

    for (const { id, lowest, highest } of spans) {
      const offsets = offsetsOf(id)

      expect(Math.min(...offsets), id).toBe(lowest)
      expect(Math.max(...offsets), id).toBe(highest)
    }
  })

  test('every drill starts and ends on do', () => {
    for (const id of TRAINING_IDS) {
      const offsets = offsetsOf(id)

      expect(offsets[0] % 12, id).toBe(0)
      expect(offsets.at(-1)! % 12, id).toBe(0)
    }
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

  /* Pentatonic has no half steps: no fa or ti anywhere */
  test('pentatonic scale uses only do re mi so la', () => {
    const pitchClasses = new Set(
      offsetsOf('pentatonicScale').map((o) => o % 12),
    )

    expect([...pitchClasses].toSorted((a, b) => a - b)).toEqual([0, 2, 4, 7, 9])
  })

  /* Only the middle note moves: the major third, then the minor one */
  test('major and minor sings the major chord, then the minor one', () => {
    expect(offsetsOf('majorMinor').slice(0, 10)).toEqual([
      0, 4, 7, 4, 0, 0, 3, 7, 3, 0,
    ])
  })

  test('half steps to so climbs one half step at a time and comes back', () => {
    expect(offsetsOf('chromaticToSo')).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0,
    ])
  })

  /* The last note stops at the end of its bar instead of being held on */
  test('every drill ends at the bar line after its last note', () => {
    for (const id of TRAINING_IDS) {
      const { notes, meter } = TRAINING_SONGS[id]
      const barBeats = meter.pulseBeats * meter.pulsesPerBar
      const beatsBeforeLast = notes
        .slice(0, -1)
        .reduce((sum, note) => sum + spanOf(note), 0)
      const lastNoteStartsInBar = beatsBeforeLast % barBeats

      expect(lastNoteStartsInBar + notes.at(-1)!.beats, id).toBe(barBeats)
    }
  })

  /* Each motif starts a bar; a breath that pushed it off the downbeat would
   * put the metronome's strong beat in the middle of the pattern */
  test('every drill comes back in on a downbeat after a breath', () => {
    for (const id of TRAINING_IDS) {
      const { notes, meter } = TRAINING_SONGS[id]
      const barBeats = meter.pulseBeats * meter.pulsesPerBar
      let startBeat = 0

      for (const note of notes) {
        startBeat += spanOf(note)
        if (note.restAfterBeats) expect(startBeat % barBeats, id).toBe(0)
      }
    }
  })

  /* Sung straight through, a drill used to be one phrase of up to 43 s at
   * the slowest speed. 12 s is about what an untrained singer holds on one
   * comfortable breath. */
  test('every drill leaves room to breathe at the slowest speed', () => {
    const MAX_PHRASE_S = 12

    for (const id of TRAINING_IDS) {
      const { notes, bpm } = TRAINING_SONGS[id]
      const beatS = 60 / (bpm * Math.min(...SPEED_OPTIONS))
      let phraseBeats = 0
      let longestBeats = 0

      for (const note of notes) {
        phraseBeats += note.beats
        longestBeats = Math.max(longestBeats, phraseBeats)
        if (note.restAfterBeats) phraseBeats = 0
      }

      expect(longestBeats * beatS, id).toBeLessThanOrEqual(MAX_PHRASE_S)
    }
  })
})
