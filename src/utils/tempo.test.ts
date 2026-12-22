import { describe, expect, test } from 'vitest'

import { isAllowedTempo, NO_BEAT, type TempoOptions } from './tempo'

const OPTIONS: TempoOptions = {
  minBpm: 50,
  maxBpm: 150,
  defaultBpm: 120,
  presets: [80, 100, 120, 140],
  beatsPerBar: 2,
  hasNoBeat: false,
}

describe('isAllowedTempo', () => {
  test.each([
    { bpm: 50, isAllowed: true },
    { bpm: 97, isAllowed: true },
    { bpm: 150, isAllowed: true },
    { bpm: 49, isAllowed: false },
    { bpm: 151, isAllowed: false },
    { bpm: 97.5, isAllowed: false },
    { bpm: NaN, isAllowed: false },
  ])('returns $isAllowed for $bpm', ({ bpm, isAllowed }) => {
    expect(isAllowedTempo(bpm, OPTIONS)).toBe(isAllowed)
  })

  test.each([true, false])(
    'allows no beat only where a program has it: %s',
    (hasNoBeat) => {
      expect(isAllowedTempo(NO_BEAT, { ...OPTIONS, hasNoBeat })).toBe(hasNoBeat)
    },
  )
})
