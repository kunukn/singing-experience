import { describe, expect, it } from 'vitest'
import { noteToFrequency } from '@/utils/noteUtils'
import { mergeDuetTones } from './duetMerge'

const C2 = noteToFrequency('C', 2)
const C3 = noteToFrequency('C', 3)
const E3 = noteToFrequency('E', 3)
const C4 = noteToFrequency('C', 4)
const E4 = noteToFrequency('E', 4)
const G4 = noteToFrequency('G', 4)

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
})
