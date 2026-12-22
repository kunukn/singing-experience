// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'

import {
  describeHarmony,
  findHarmonies,
  type PlacedNote,
  placeSung,
  stripeNotes,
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

describe('stripeNotes', () => {
  const stripes = (notes: PlacedNote[]) =>
    new Map(
      stripeNotes(notes).map(({ slot, stripeIndex, stripeCount }) => [
        slot,
        `${stripeIndex + 1}/${stripeCount}`,
      ]),
    )

  test('should put the voice that sings a unison higher on top', () => {
    const shown = stripes([
      note(0, C4 - 0.1, 0, 1000),
      note(1, C4 + 0.1, 50, 1000),
    ])

    expect(shown.get(1)).toBe('1/2')
    expect(shown.get(0)).toBe('2/2')
  })

  test.each([
    { given: 'on other notes', other: note(1, E4, 0, 1000) },
    { given: 'one after the other', other: note(1, C4, 1000, 2000) },
    { given: 'handing the note over', other: note(1, C4, 960, 2000) },
  ])('should give voices $given a full row each', ({ other }) => {
    const shown = stripes([note(0, C4, 0, 1000), other])

    expect([...shown.values()]).toEqual(['1/1', '1/1'])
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
