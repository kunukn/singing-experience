// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import {
  describeHarmony,
  findHarmonies,
  nameVoices,
  notesWithNames,
  placeCurves,
  type PlacedNote,
  placeSung,
  soundingAt,
  transposeSinging,
  tuneSinging,
} from './choirHarmony'
import { DEFAULT_TRACK_SETTINGS } from './tracks'

const C3 = 48
const G3 = 55
const C4 = 60
const E4 = 64
const G4 = 67
const G5 = 79

const note = (
  slot: number,
  midi: number,
  startMs: number,
  endMs: number,
): PlacedNote => ({ slot, midi, startMs, endMs })

describe('transposeSinging', () => {
  test('should move every pitch, and leave no pitch as it is', () => {
    const when = { startMs: 0, endMs: 1000 }

    const { notes, slides, unclear, pitchLine } = transposeSinging(
      {
        notes: [{ ...when, midi: C4 }],
        slides: [{ ...when, midi: C4, endMidi: E4 }],
        unclear: [
          { ...when, midi: C4 },
          { ...when, midi: null },
        ],
        pitchLine: {
          startMs: 0,
          hopMs: 10,
          midi: Float32Array.of(C4, Number.NaN),
        },
      },
      7,
    )

    expect(notes[0].midi).toBe(G4)
    expect(slides[0]).toEqual({ ...when, midi: G4, endMidi: 71 })
    expect(unclear.map(({ midi }) => midi)).toEqual([G4, null])
    expect([...pitchLine.midi]).toEqual([G4, Number.NaN])
  })
})

describe('tuneSinging', () => {
  /* One note, sung at `midis`, a reading every 10 ms */
  function tune(midis: number[], midi: number) {
    const { notes, pitchLine } = tuneSinging({
      notes: [{ startMs: 0, endMs: midis.length * 10, midi }],
      slides: [],
      unclear: [],
      pitchLine: { startMs: 0, hopMs: 10, midi: Float32Array.from(midis) },
    })

    return { midi: notes[0].midi, line: [...pitchLine.midi] }
  }

  test('should put a note sung sharp or flat right on its pitch', () => {
    expect(tune([60.3, 60.2, 60.4], 60.3)).toEqual({
      midi: C4,
      line: [C4, C4, C4],
    })
    expect(tune([59.7, 59.8, Number.NaN], 59.75)).toEqual({
      midi: C4,
      line: [C4, C4, Number.NaN],
    })
  })

  /* As the sound does: it holds on to a note past the halfway point */
  test('should draw a note sung near halfway where autotune puts it', () => {
    expect(tune([60.4, 60.55, 60.55, 60.55], 60.55).midi).toBe(C4)
  })
})

describe('placeSung', () => {
  const TAKE_MS = 4000
  const notes = [
    { midi: C4, startMs: 500, endMs: 1500 },
    { midi: E4, startMs: 2000, endMs: 3000 },
  ]
  const spans = (timing: Partial<typeof DEFAULT_TRACK_SETTINGS>) =>
    placeSung(0, notes, { ...DEFAULT_TRACK_SETTINGS, ...timing }, TAKE_MS).map(
      ({ midi, startMs, endMs }) => [midi, startMs, endMs],
    )

  test('should move along with the track', () => {
    expect(spans({ offsetMs: 300 })).toEqual([
      [C4, 800, 1800],
      [E4, 2300, 3300],
    ])
  })

  test('should cut a note at the trim and drop what is trimmed off', () => {
    expect(spans({ trim: { startMs: 1000, endMs: 1900 } })).toEqual([
      [C4, 1000, 1500],
    ])
  })

  test('should shift only what comes after a split', () => {
    expect(spans({ splits: [{ takeMs: 1800, shiftMs: 400 }] })).toEqual([
      [C4, 500, 1500],
      [E4, 2400, 3400],
    ])
  })

  test('should keep a note whole across a split that moved nothing', () => {
    expect(spans({ splits: [{ takeMs: 1000, shiftMs: 0 }] })).toEqual([
      [C4, 500, 1500],
      [E4, 2000, 3000],
    ])
  })
})

describe('placeCurves', () => {
  const HOP_MS = 100
  const TAKE_MS = 1000
  const NONE = Number.NaN
  /* Readings at 0, 100, … 900 ms, each its own pitch to tell them apart */
  const midi = Float32Array.from([50, 51, 52, NONE, 54, 55, 56, 57, 58, 59])
  const curves = (timing: Partial<typeof DEFAULT_TRACK_SETTINGS> = {}) =>
    placeCurves(
      0,
      { startMs: 0, hopMs: HOP_MS, midi },
      { ...DEFAULT_TRACK_SETTINGS, ...timing },
      TAKE_MS,
    ).map(({ startMs, midis }) => [startMs, [...midis]])

  test('should break where there is no pitch, and move with the track', () => {
    expect(curves({ offsetMs: 300 })).toEqual([
      [300, [50, 51, 52]],
      [700, [54, 55, 56, 57, 58, 59]],
    ])
  })

  test('should leave out what is trimmed off', () => {
    expect(curves({ trim: { startMs: 100, endMs: 600 } })).toEqual([
      [100, [51, 52]],
      [400, [54, 55]],
    ])
  })

  test('should break at a split and shift only what comes after', () => {
    expect(curves({ splits: [{ takeMs: 600, shiftMs: 200 }] })).toEqual([
      [0, [50, 51, 52]],
      [400, [54, 55]],
      [800, [56, 57, 58, 59]],
    ])
  })
})

describe('soundingAt', () => {
  const notes = [note(0, G4, 0, 1000), note(1, C4, 0, 1000)]
  const slides = [
    { slot: 0, midi: G4, endMidi: G4 + 2, startMs: 1000, endMs: 1200 },
  ]
  const curves = [
    {
      slot: 0,
      startMs: 1000,
      hopMs: 100,
      midis: Float32Array.from([G4, G4 + 1, G4 + 2]),
    },
  ]
  const at = (ms: number) =>
    soundingAt(ms, notes, slides, curves).map(({ slot, midi }) => [slot, midi])

  test('should list the notes, lowest voice first', () => {
    expect(at(500)).toEqual([
      [1, C4],
      [0, G4],
    ])
  })

  test('should give the pitch a sliding voice is passing', () => {
    expect(at(1100)).toEqual([[0, G4 + 1]])
  })

  test('should be empty where no one sings', () => {
    expect(at(2000)).toEqual([])
  })
})

describe('nameVoices', () => {
  /* Rounded alone, the upper voice would be G♯4 */
  test('should count the cents from the note it names', () => {
    const [low, high] = nameVoices([
      { slot: 1, midi: C4 + 0.4 },
      { slot: 0, midi: G4 + 0.6 },
    ])

    expect(low).toMatchObject({ slot: 1, noteMidi: C4 })
    expect(low.cents).toBeCloseTo(40)
    expect(high).toMatchObject({ slot: 0, noteMidi: G4 })
    expect(high.cents).toBeCloseTo(60)
  })
})

describe('notesWithNames', () => {
  /* A name is as wide as 200 ms and as high as one and a half semitones */
  const scale = {
    pxPerMs: 0.1,
    pxPerSemitone: 10,
    nameWidth: 20,
    nameHeight: 15,
  }

  test.each([
    {
      given: 'every note with room',
      notes: [note(0, C4, 0, 500), note(1, E4, 0, 500), note(0, C4, 600, 900)],
      named: [0, 1, 0],
    },
    {
      given: 'a unison once',
      notes: [note(0, C4, 0, 500), note(1, C4 + 0.1, 50, 500)],
      named: [0],
    },
    {
      given: 'no note narrower than its name',
      notes: [note(0, C4, 0, 150), note(1, C4, 50, 500)],
      named: [1],
    },
  ])('should name $given', ({ notes, named }) => {
    expect(notesWithNames(notes, scale).map(({ slot }) => slot)).toEqual(named)
  })
})

describe('findHarmonies', () => {
  const slotsAt = (notes: PlacedNote[], ms: number) =>
    findHarmonies(notes)
      .find(({ startMs, endMs }) => ms >= startMs && ms < endMs)
      ?.notes.map(({ slot }) => slot)

  test('should list who sings, lowest voice first', () => {
    const notes = [note(0, G4, 0, 1000), note(1, C4, 0, 2000)]

    expect(slotsAt(notes, 500)).toEqual([1, 0])
    expect(slotsAt(notes, 1500)).toEqual([1])
  })

  test('should go straight to the next notes when voices come in unevenly', () => {
    const notes = [
      note(0, C4, 0, 1000),
      note(1, G4, 0, 1040),
      note(0, E4, 1010, 2000),
      note(1, C4, 1080, 2000),
    ]
    const heard = findHarmonies(notes).map((harmony) =>
      harmony.notes.map(({ midi }) => midi),
    )

    expect(heard).toEqual([
      [C4, G4],
      [C4, E4],
    ])
  })

  test('should be silent between notes that are far apart', () => {
    const notes = [note(0, C4, 500, 1000), note(0, C4, 2000, 3000)]

    expect(slotsAt(notes, 100)).toEqual([])
    expect(slotsAt(notes, 1500)).toEqual([])
    expect(slotsAt(notes, 2500)).toEqual([0])
  })
})

describe('describeHarmony', () => {
  test.each([
    { given: 'one voice', midis: [C4], name: null },
    { given: 'a unison', midis: [C4, C4 + 0.2], name: { kind: 'sameNote' } },
    {
      given: 'a fifth',
      midis: [C4, G4],
      name: { kind: 'interval', semitones: 7 },
    },
    {
      given: 'a fifth with an octave between',
      midis: [C4, G5],
      name: { kind: 'interval', semitones: 7 },
    },
    {
      given: 'two octaves',
      midis: [C3, C4, C4 + 12],
      name: { kind: 'interval', semitones: 12 },
    },
    {
      given: 'a fifth and the octave',
      midis: [C3, G3, C4],
      name: { kind: 'interval', semitones: 7 },
    },
    {
      given: 'a major chord',
      midis: [C4, E4, G4],
      name: { kind: 'chord', name: 'C' },
    },
    {
      given: 'a chord over its third',
      midis: [E4, G4, C4 + 12],
      name: { kind: 'chord', name: 'C/E' },
    },
    { given: 'a cluster', midis: [C4, C4 + 1, C4 + 2], name: null },
  ])('should name $given', ({ midis, name }) => {
    expect(describeHarmony(midis).name).toEqual(name)
  })

  /* Rounded alone, these are C4 and C♯4 */
  test('should not split a unison sung halfway between two notes', () => {
    const { noteMidis, name } = describeHarmony([C4 + 0.45, C4 + 0.55])

    expect(noteMidis).toEqual([C4, C4])
    expect(name).toEqual({ kind: 'sameNote' })
  })
})
