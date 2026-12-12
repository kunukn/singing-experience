import { describe, expect, it } from 'vitest'
import { noteToFrequency } from '@/utils/noteUtils'
import { mergeDuetTones } from './duetMerge'

const A4 = noteToFrequency('A', 4)
const A5 = noteToFrequency('A', 5)
const C2 = noteToFrequency('C', 2)
const C3 = noteToFrequency('C', 3)
const E3 = noteToFrequency('E', 3)
const C4 = noteToFrequency('C', 4)
const E4 = noteToFrequency('E', 4)
const G4 = noteToFrequency('G', 4)
const G5 = noteToFrequency('G', 5)

const NO_LANES = { lowHz: null, highHz: null }

describe('mergeDuetTones', () => {
  it('adds the upper voice of an octave the spectrum hears as one', () => {
    expect(mergeDuetTones([C3], { lowHz: C3, highHz: C4 })).toEqual([C3, C4])
  })

  it('adds the upper voice of a twelfth', () => {
    expect(mergeDuetTones([C3], { lowHz: C3, highHz: G4 })).toEqual([C3, G4])
  })

  it('keeps the spectrum when it already hears two tones', () => {
    /* Close intervals are the spectrum's strength; the band split's lanes,
     * whatever they say, must not replace them. */
    expect(mergeDuetTones([C3, E3], { lowHz: C3, highHz: C4 })).toEqual([
      C3,
      E3,
    ])
  })

  it('ignores a high lane that is not a whole-number multiple', () => {
    /* C3 + E4 is no blind spot: the spectrum would have heard a real E4 */
    expect(mergeDuetTones([C3], { lowHz: C3, highHz: E4 })).toEqual([C3])
  })

  it('ignores lanes that describe a different voice', () => {
    /* A common-subharmonic lock: the low lane reads C2 under C3 + C4 */
    expect(mergeDuetTones([C3], { lowHz: C2, highHz: C4 })).toEqual([C3])
  })

  it('keeps a solo tone when the high lane is empty', () => {
    expect(mergeDuetTones([C3], { lowHz: C3, highHz: null })).toEqual([C3])
  })

  it('adds nothing when the spectrum hears nothing', () => {
    /* The spectrum is the gate: lanes alone may be room tone */
    expect(mergeDuetTones([], { lowHz: C3, highHz: C4 })).toEqual([])
  })

  describe('with a series voice', () => {
    it('adds the voice the series found', () => {
      expect(
        mergeDuetTones([C3], NO_LANES, { voiceHz: C4, isMeasurable: true }),
      ).toEqual([C3, C4])
    })

    it('drops a stray partial of the voice it found', () => {
      /* A C3 + C4 duet showed C3 + G5: G5 is C4's 3rd partial */
      expect(
        mergeDuetTones([C3, G5], NO_LANES, { voiceHz: C4, isMeasurable: true }),
      ).toEqual([C3, C4])
    })

    it('stands aside when the spectrum hears a voice it cannot explain', () => {
      /* C3 + E4 is the spectrum's own pair; E4's partials are what drifted */
      expect(
        mergeDuetTones([C3, E4], NO_LANES, { voiceHz: C4, isMeasurable: true }),
      ).toEqual([C3, E4])
    })

    it('overrules the band split when the series was measured', () => {
      /* Through a room, a solo A4's 2nd partial passed the high lane's gate */
      expect(
        mergeDuetTones(
          [A4],
          { lowHz: A4, highHz: A5 },
          { voiceHz: null, isMeasurable: true },
        ),
      ).toEqual([A4])
    })
  })
})
