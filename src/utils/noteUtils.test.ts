import { describe, expect, test } from 'vitest'
import {
  buildChromaticDisplayScale,
  buildScale,
  buildScaleModeGroups,
  buildStartToneOptions,
  C3_MIDI,
  frequencyToNote,
  frequencyToNoteName,
  groupStartToneOptions,
  midiToFlatLabel,
  midiToFrequency,
  midiToNoteLabel,
  noteToFrequency,
  SCALE_MODE_SEMITONES,
  snapFrequencyToSemitone,
  snapMidiWithHysteresis,
  START_TONE_GROUPS,
  START_TONE_OPTIONS,
} from './noteUtils'
import type { ScaleMode } from './noteUtils'

describe('frequencyToNote', () => {
  test('returns A4 at 440 Hz with 0 cents', () => {
    const result = frequencyToNote(440)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('A')
    expect(result!.octave).toBe(4)
    expect(result!.cents).toBe(0)
    expect(result!.midiNote).toBe(69)
  })

  test('returns C4 (middle C) at ~261.63 Hz', () => {
    const result = frequencyToNote(261.63)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('C')
    expect(result!.octave).toBe(4)
    expect(Math.abs(result!.cents)).toBeLessThanOrEqual(1)
  })

  test('detects B3 with positive cents for slightly sharp frequency', () => {
    const b3Perfect = noteToFrequency('B', 3)
    const b3Sharp20 = b3Perfect * Math.pow(2, 20 / 1200)
    const result = frequencyToNote(b3Sharp20)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('B')
    expect(result!.octave).toBe(3)
    expect(result!.cents).toBe(20)
  })

  test('detects negative cents for flat frequency', () => {
    const a4Flat = 440 * Math.pow(2, -30 / 1200)
    const result = frequencyToNote(a4Flat)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('A')
    expect(result!.octave).toBe(4)
    expect(result!.cents).toBe(-30)
  })

  test('returns null for zero frequency', () => {
    expect(frequencyToNote(0)).toBeNull()
  })

  test('returns null for negative frequency', () => {
    expect(frequencyToNote(-100)).toBeNull()
  })

  test('returns null for Infinity', () => {
    expect(frequencyToNote(Infinity)).toBeNull()
  })

  test('handles very low frequency (C2)', () => {
    const result = frequencyToNote(65.41)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('C')
    expect(result!.octave).toBe(2)
  })

  test('handles very high frequency (C6)', () => {
    const result = frequencyToNote(1046.5)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('C')
    expect(result!.octave).toBe(6)
  })

  test('handles very high frequency (C7)', () => {
    const result = frequencyToNote(2093.0)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('C')
    expect(result!.octave).toBe(7)
  })
})

describe('noteToFrequency', () => {
  test('returns 440 for A4', () => {
    expect(noteToFrequency('A', 4)).toBeCloseTo(440, 1)
  })

  test('returns ~261.63 for C4', () => {
    expect(noteToFrequency('C', 4)).toBeCloseTo(261.63, 1)
  })

  test('round-trips correctly with frequencyToNote', () => {
    const hz = noteToFrequency('F#', 3)
    const result = frequencyToNote(hz)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('F#')
    expect(result!.octave).toBe(3)
    expect(result!.cents).toBe(0)
  })
})

describe('midiToFrequency', () => {
  test('returns 440 for MIDI 69 (A4)', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 1)
  })

  test('returns ~261.63 for MIDI 60 (C4)', () => {
    expect(midiToFrequency(60)).toBeCloseTo(261.63, 1)
  })

  test('returns ~130.81 for MIDI 48 (C3)', () => {
    expect(midiToFrequency(48)).toBeCloseTo(130.81, 1)
  })
})

describe('reference pitch (A4 ≠ 440)', () => {
  test('432 Hz reads as A4 dead on when A4 = 432', () => {
    const result = frequencyToNote(432, undefined, 432)
    expect(result!.note).toBe('A')
    expect(result!.octave).toBe(4)
    expect(result!.cents).toBe(0)
  })

  test('440 Hz reads as A4 +32¢ when A4 = 432', () => {
    const result = frequencyToNote(440, undefined, 432)
    expect(result!.note).toBe('A')
    expect(result!.cents).toBe(32)
  })

  test('note frequencies scale by the reference ratio', () => {
    expect(noteToFrequency('E', 2, 432)).toBeCloseTo(
      (noteToFrequency('E', 2) * 432) / 440,
      6,
    )
    expect(midiToFrequency(69, 432)).toBe(432)
  })

  test('round-trips on a shifted grid', () => {
    const result = frequencyToNote(
      noteToFrequency('G', 3, 433.2),
      undefined,
      433.2,
    )
    expect(result!.note).toBe('G')
    expect(result!.octave).toBe(3)
    expect(result!.cents).toBe(0)
  })
})

describe('snapFrequencyToSemitone', () => {
  test.each([
    { cents: 30, label: 'sharp' },
    { cents: -30, label: 'flat' },
    { cents: 0, label: 'in tune' },
  ])('snaps G3 sung $label to exactly G3', ({ cents }) => {
    const g3 = noteToFrequency('G', 3)
    const sung = g3 * Math.pow(2, cents / 1200)

    expect(snapFrequencyToSemitone(sung)).toBeCloseTo(g3, 6)
  })

  test('snaps to the next semitone past the midpoint', () => {
    const sung = noteToFrequency('G', 3) * Math.pow(2, 60 / 1200) // G3 +60¢

    expect(snapFrequencyToSemitone(sung)).toBeCloseTo(
      noteToFrequency('G#', 3),
      6,
    )
  })
})

describe('snapMidiWithHysteresis', () => {
  const MARGIN = 0.6

  test('rounds when there is no previous note', () => {
    expect(snapMidiWithHysteresis(48.55, null, MARGIN)).toBe(49)
  })

  test.each([
    { midi: 48.55, expected: 48 },
    { midi: 47.45, expected: 48 },
    { midi: 48.61, expected: 49 },
    { midi: 47.39, expected: 47 },
    { midi: 50.4, expected: 50 },
  ])('snaps $midi to $expected when previously on 48', ({ midi, expected }) => {
    expect(snapMidiWithHysteresis(midi, 48, MARGIN)).toBe(expected)
  })
})

describe('frequencyToNote — hysteresis', () => {
  test('stays on B3 at exactly +50 cents when previousMidi is B3 (59)', () => {
    const b3 = noteToFrequency('B', 3)
    const hz = b3 * Math.pow(2, 50 / 1200)
    const result = frequencyToNote(hz, 59)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('B')
    expect(result!.octave).toBe(3)
    expect(result!.midiNote).toBe(59)
  })

  test('switches to C4 at +51 cents when previousMidi is B3 (59)', () => {
    const b3 = noteToFrequency('B', 3)
    const hz = b3 * Math.pow(2, 51 / 1200)
    const result = frequencyToNote(hz, 59)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('C')
    expect(result!.octave).toBe(4)
    expect(result!.midiNote).toBe(60)
  })

  test('stays on B3 at -50 cents when previousMidi is B3 (59)', () => {
    const b3 = noteToFrequency('B', 3)
    const hz = b3 * Math.pow(2, -50 / 1200)
    const result = frequencyToNote(hz, 59)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('B')
    expect(result!.octave).toBe(3)
    expect(result!.midiNote).toBe(59)
  })

  test('switches to A#3 at -51 cents when previousMidi is B3 (59)', () => {
    const b3 = noteToFrequency('B', 3)
    const hz = b3 * Math.pow(2, -51 / 1200)
    const result = frequencyToNote(hz, 59)
    expect(result).not.toBeNull()
    expect(result!.note).toBe('A#')
    expect(result!.octave).toBe(3)
    expect(result!.midiNote).toBe(58)
  })

  test('behaves like Math.round without previousMidi at +50 cents', () => {
    const b3 = noteToFrequency('B', 3)
    const hz = b3 * Math.pow(2, 50 / 1200)
    const result = frequencyToNote(hz)
    expect(result).not.toBeNull()
    /* Without hysteresis the midpoint rounds up → C4 */
    expect(result!.midiNote).toBe(60)
  })
})

describe('frequencyToNoteName', () => {
  test('returns "A4" for 440 Hz', () => {
    expect(frequencyToNoteName(440)).toBe('A4')
  })

  test('returns "C4" for ~261.63 Hz', () => {
    expect(frequencyToNoteName(261.63)).toBe('C4')
  })

  test('returns null for invalid frequency', () => {
    expect(frequencyToNoteName(0)).toBeNull()
  })
})

describe('buildScale', () => {
  /* Every mode has a step table and a solfège list, kept by hand side by side.
   * A list one label short leaves the top note without a name; one label too
   * many, or a table that stops short of the octave, takes its closing DO. */
  test('runs every mode from DO on the root to DO an octave up', () => {
    for (const mode of Object.keys(SCALE_MODE_SEMITONES) as ScaleMode[]) {
      const scale = buildScale(C3_MIDI, mode)

      expect(scale[0], mode).toEqual({ solfege: 'DO', note: 'C', octave: 3 })
      expect(scale.at(-1), mode).toEqual({
        solfege: 'DO',
        note: 'C',
        octave: 4,
      })
    }
  })

  test('ionian from C3 returns DO RE MI FA SO LA TI DO solfège labels', () => {
    const scale = buildScale(C3_MIDI, 'ionian')
    expect(scale.map((n) => n.solfege)).toEqual([
      'DO',
      'RE',
      'MI',
      'FA',
      'SO',
      'LA',
      'TI',
      'DO',
    ])
  })

  test('harmonicMinor from C3 has raised 7th (B)', () => {
    const scale = buildScale(C3_MIDI, 'harmonicMinor')
    /* harmonicMinor semitones: [0,2,3,5,7,8,11,12] — index 6 (TI) = 11 semitones = B */
    expect(scale[6].note).toBe('B')
    expect(scale[6].solfege).toBe('TI')
  })

  test('phrygianDominant from C3 has flattened 2nd (C#) and major 3rd (E)', () => {
    const scale = buildScale(C3_MIDI, 'phrygianDominant')
    /* phrygianDominant semitones: [0,1,4,5,7,8,10,12] */
    expect(scale[1].note).toBe('C#') // RE = 1 semitone
    expect(scale[2].note).toBe('E') // MI = 4 semitones
  })

  test('leadingWholeTone from C3 has augmented 6th (A#)', () => {
    const scale = buildScale(C3_MIDI, 'leadingWholeTone')
    /* leadingWholeTone semitones: [0,2,4,6,8,10,11,12] — index 5 = 10 = A# */
    expect(scale[5].note).toBe('A#')
  })

  test('uses ionian as default mode', () => {
    const explicit = buildScale(C3_MIDI, 'ionian')
    const defaultMode = buildScale(C3_MIDI)
    expect(defaultMode.map((n) => n.note)).toEqual(explicit.map((n) => n.note))
  })
})

describe('buildChromaticDisplayScale', () => {
  test('returns 13 notes from C3 to C4', () => {
    const scale = buildChromaticDisplayScale(C3_MIDI)

    expect(scale).toHaveLength(13)
    expect(scale[0]).toEqual({ note: 'C', octave: 3, semitone: 0 })
    expect(scale[1]).toEqual({ note: 'C#', octave: 3, semitone: 1 })
    expect(scale[12]).toEqual({ note: 'C', octave: 4, semitone: 12 })
  })

  test('semitone values are 0 through 12', () => {
    const scale = buildChromaticDisplayScale(C3_MIDI)

    expect(scale.map((n) => n.semitone)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
  })

  test('works with a non-C root (G3)', () => {
    const g3Midi = C3_MIDI + 7
    const scale = buildChromaticDisplayScale(g3Midi)

    expect(scale).toHaveLength(13)
    expect(scale[0]).toEqual({ note: 'G', octave: 3, semitone: 0 })
    expect(scale[12]).toEqual({ note: 'G', octave: 4, semitone: 12 })
  })
})

describe('buildScale - bebop scales', () => {
  test('majorBebop produces 9 notes with correct solfege labels', () => {
    const scale = buildScale(C3_MIDI, 'majorBebop')

    expect(scale).toHaveLength(9)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[5].solfege).toBe('♭LA')
    expect(scale[6].solfege).toBe('LA')
    expect(scale[8].solfege).toBe('DO')
  })

  test('majorBebop starts and ends on the same note (octave apart)', () => {
    const scale = buildScale(C3_MIDI, 'majorBebop')

    expect(scale[0].note).toBe('C')
    expect(scale[8].note).toBe('C')
    expect(scale[8].octave).toBe(scale[0].octave + 1)
  })

  test('dominantBebop produces 9 notes with chromatic passing tone between ♭7 and 7', () => {
    const scale = buildScale(C3_MIDI, 'dominantBebop')

    expect(scale).toHaveLength(9)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[6].solfege).toBe('♭TI')
    expect(scale[7].solfege).toBe('TI')
    expect(scale[8].solfege).toBe('DO')
  })

  test('minorBebop produces 9 notes', () => {
    const scale = buildScale(C3_MIDI, 'minorBebop')

    expect(scale).toHaveLength(9)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[8].solfege).toBe('DO')
  })
})

describe('buildScale - blues & pentatonic scales', () => {
  test('minorPentatonic produces 6 notes', () => {
    const scale = buildScale(C3_MIDI, 'minorPentatonic')

    expect(scale).toHaveLength(6)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[1].solfege).toBe('♭MI')
    expect(scale[5].solfege).toBe('DO')
  })

  test('majorPentatonic produces 6 notes', () => {
    const scale = buildScale(C3_MIDI, 'majorPentatonic')

    expect(scale).toHaveLength(6)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[2].solfege).toBe('MI')
    expect(scale[5].solfege).toBe('DO')
  })

  test('minorBlues produces 7 notes with blue note (♭SO)', () => {
    const scale = buildScale(C3_MIDI, 'minorBlues')

    expect(scale).toHaveLength(7)
    expect(scale[3].solfege).toBe('♭SO')
    expect(scale[4].solfege).toBe('SO')
  })

  test('majorBlues produces 7 notes', () => {
    const scale = buildScale(C3_MIDI, 'majorBlues')

    expect(scale).toHaveLength(7)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[2].solfege).toBe('♭MI')
    expect(scale[3].solfege).toBe('MI')
    expect(scale[6].solfege).toBe('DO')
  })
})

describe('buildScale - symmetric scales', () => {
  test('wholeTone produces 7 notes with equal 2-semitone steps', () => {
    const scale = buildScale(C3_MIDI, 'wholeTone')

    expect(scale).toHaveLength(7)
    expect(scale.map((step) => step.note)).toEqual([
      'C',
      'D',
      'E',
      'F#',
      'G#',
      'A#',
      'C',
    ])
    expect(scale[0].solfege).toBe('DO')
    expect(scale[3].solfege).toBe('♯FA')
    expect(scale[6].solfege).toBe('DO')
  })

  test('diminishedHalfWhole produces 9 notes', () => {
    const scale = buildScale(C3_MIDI, 'diminishedHalfWhole')

    expect(scale).toHaveLength(9)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[1].solfege).toBe('♭RE')
    expect(scale[8].solfege).toBe('DO')
  })

  test('diminishedWholeHalf produces 9 notes', () => {
    const scale = buildScale(C3_MIDI, 'diminishedWholeHalf')

    expect(scale).toHaveLength(9)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[1].solfege).toBe('RE')
    expect(scale[8].solfege).toBe('DO')
  })

  test('augmented produces 7 notes', () => {
    const scale = buildScale(C3_MIDI, 'augmented')

    expect(scale).toHaveLength(7)
    expect(scale[0].solfege).toBe('DO')
    expect(scale[4].solfege).toBe('♯SO')
    expect(scale[6].solfege).toBe('DO')
  })
})

const C_SHARP_4_MIDI = 61
const F_SHARP_4_MIDI = 66
const C4_MIDI = 60
const E4_MIDI = 64
const B3_MIDI = 59

describe('midiToNoteLabel', () => {
  test('spells accidentals as sharps by default', () => {
    expect(midiToNoteLabel(C_SHARP_4_MIDI).label).toBe('C♯4')
    expect(midiToNoteLabel(C_SHARP_4_MIDI, { showOctave: false }).label).toBe(
      'C♯',
    )
  })

  test('spells accidentals as flats on request', () => {
    expect(midiToNoteLabel(C_SHARP_4_MIDI, { preferFlats: true }).label).toBe(
      'D♭4',
    )
    expect(midiToNoteLabel(F_SHARP_4_MIDI, { preferFlats: true }).label).toBe(
      'G♭4',
    )
    expect(
      midiToNoteLabel(C_SHARP_4_MIDI, { showOctave: false, preferFlats: true })
        .label,
    ).toBe('D♭')
  })

  test('leaves naturals alone in flat spelling', () => {
    /* E and B in particular are never respelled F♭/C♭ — FLAT_NOTE_NAMES only
     * covers the five pitch classes with a flat name worth teaching. */
    expect(midiToNoteLabel(C4_MIDI, { preferFlats: true }).label).toBe('C4')
    expect(midiToNoteLabel(E4_MIDI, { preferFlats: true }).label).toBe('E4')
    expect(midiToNoteLabel(B3_MIDI, { preferFlats: true }).label).toBe('B3')
  })

  test('keeps the sharp note name whatever the spelling', () => {
    /* `note` doubles as a sample key and a Tone.js pitch string, so a flat
     * spelling must never reach it — 'D♭4' matches no sample. */
    const flat = midiToNoteLabel(C_SHARP_4_MIDI, { preferFlats: true })

    expect(flat.note).toBe('C#')
    expect(flat.octave).toBe(4)
  })
})

describe('midiToFlatLabel', () => {
  test('names the five accidentals and nothing else', () => {
    expect(midiToFlatLabel(C_SHARP_4_MIDI)).toBe('D♭')
    expect(midiToFlatLabel(F_SHARP_4_MIDI)).toBe('G♭')
    expect(midiToFlatLabel(C4_MIDI)).toBeNull()
    expect(midiToFlatLabel(E4_MIDI)).toBeNull()
  })
})

describe('buildScaleModeGroups', () => {
  /* Stand-ins for vue-i18n: echo the group id, keep the catalogue's English mode
   * name, so grouping can be asserted without loading the locale files. */
  const groupLabel = (groupId: string) => groupId
  const modeLabel = ({ label }: { label: string }) => label

  const build = (modes?: readonly ScaleMode[]) =>
    buildScaleModeGroups({ groupLabel, modeLabel, modes })

  test('orders the groups from the popular scales to the symmetric ones', () => {
    expect(build().map((group) => group.id)).toEqual([
      'popular',
      'church',
      'melodicMinor',
      'harmonicMinor',
      'harmonicMajor',
      'world',
      'bebop',
      'symmetric',
    ])
  })

  /* Against the step table, not the catalogue the builder reads: a mode left
   * out of the catalogue, or listed under two groups, would otherwise match
   * itself. The table's keys are unique, so a duplicate row fails too. */
  test('offers every mode exactly once', () => {
    const ids = build().flatMap((group) => group.items.map((item) => item.id))

    expect(ids.toSorted()).toEqual(Object.keys(SCALE_MODE_SEMITONES).toSorted())
  })

  test('leads with the two names everyone knows', () => {
    const [popular] = build()

    expect(popular.id).toBe('popular')
    expect(popular.items.slice(0, 2).map((item) => item.id)).toEqual([
      'ionian',
      'aeolian',
    ])
  })

  test('drops groups left empty by a subset', () => {
    const groups = build(['ionian', 'lydian', 'augmented'])

    expect(groups.map((group) => group.id)).toEqual([
      'popular',
      'church',
      'symmetric',
    ])
  })

  test('keeps catalogue order regardless of the order modes are listed in', () => {
    const groups = build(['minorBlues', 'aeolian', 'ionian'])

    expect(groups[0].items.map((item) => item.id)).toEqual([
      'ionian',
      'aeolian',
      'minorBlues',
    ])
  })
})

describe('buildStartToneOptions', () => {
  test('keeps the shared list at 25 tones from G4 down to G2', () => {
    expect(START_TONE_OPTIONS).toHaveLength(25)
    expect(START_TONE_OPTIONS[0].label).toBe('G4')
    expect(START_TONE_OPTIONS.at(-1)!.label).toBe('G2')
  })

  test('runs from the highest offset down to the lowest, both included', () => {
    const options = buildStartToneOptions(2, -8)

    expect(options.map((option) => option.offset)).toEqual([
      2, 1, 0, -1, -2, -3, -4, -5, -6, -7, -8,
    ])
    expect(options[0].label).toBe('D3')
    expect(options.at(-1)!.label).toBe('E2')
  })

  test('sets each MIDI note as the offset from C3', () => {
    /* Eight semitones below C3 is E2, MIDI 40 */
    const [option] = buildStartToneOptions(-8, -8)

    expect(option.midiNote).toBe(40)
  })
})

describe('groupStartToneOptions', () => {
  test('orders the tiers high, mid, low and keeps every option', () => {
    const groups = groupStartToneOptions(buildStartToneOptions(19, -8))

    expect(groups.map((group) => group.voiceTier)).toEqual([
      'high',
      'mid',
      'low',
    ])
    expect(groups.flatMap((group) => group.items)).toHaveLength(28)
  })

  test('puts the tones below G2 in the low tier', () => {
    const groups = groupStartToneOptions(buildStartToneOptions(-6, -8))

    expect(groups).toHaveLength(1)
    expect(groups[0].voiceTier).toBe('low')
  })

  test('splits the shared list into tiers at B3 and D♯3', () => {
    /* The lowest high tone is B3 (MIDI 59) and the lowest mid tone D♯3 (51) */
    const edges = START_TONE_GROUPS.map((group) => [
      group.voiceTier,
      group.items[0].label,
      group.items.at(-1)!.label,
    ])

    expect(edges).toEqual([
      ['high', 'G4', 'B3'],
      ['mid', 'A♯3', 'D♯3'],
      ['low', 'D3', 'G2'],
    ])
  })
})
