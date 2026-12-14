import { describe, expect, test } from 'vitest'

import type { PitchTrack } from '@/components/song-analyser/pitchTrack'

import { buildAutotuneNotes } from './autotuneNotes'

/* Only the timing fields are read: 20 ms frames, centred 10 ms in */
const TRACK = { hopMs: 20, windowMs: 20 } as PitchTrack

function build(sung: number[], target: number[]) {
  return buildAutotuneNotes(TRACK, {
    sungMidi: Float32Array.from(sung),
    targetMidi: Float32Array.from(target),
  })
}

describe('buildAutotuneNotes', () => {
  test('makes one note of a run on one target, with the average cents', () => {
    /* 10 cents flat, then 30 cents flat: 20 cents flat on average */
    const notes = build([59.9, 59.7], [60, 60])

    expect(notes).toHaveLength(1)
    expect(notes[0].midi).toBe(60)
    expect(notes[0].startMs).toBeCloseTo(0)
    expect(notes[0].endMs).toBeCloseTo(40)
    expect(notes[0].centsFromGrid).toBeCloseTo(-20)
  })

  test('starts a new note when the target changes', () => {
    const notes = build([60.1, 61.9], [60, 62])

    expect(notes.map((note) => note.midi)).toEqual([60, 62])
    expect(notes[1].startMs).toBeCloseTo(notes[0].endMs)
  })

  test('splits a note where the singing stops', () => {
    const notes = build([60, Number.NaN, 60], [60, Number.NaN, 60])

    expect(notes).toHaveLength(2)
    expect(notes[1].startMs).toBeCloseTo(40)
  })

  test('makes no notes of silence', () => {
    expect(build([Number.NaN, Number.NaN], [Number.NaN, Number.NaN])).toEqual(
      [],
    )
  })
})
