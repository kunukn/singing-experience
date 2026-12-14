import { describe, expect, test } from 'vitest'

import { AMOUNT_MAX, AMOUNT_MIN, byAmount } from './voiceEffects'

describe('byAmount', () => {
  /* Chipmunk's 3 to 12 semitones: the lowest step still shifts by 3, since
   * there is no "off" step on the slider */
  test('should give the lightest setting at the lowest step', () => {
    expect(byAmount(AMOUNT_MIN, 3, 12)).toBe(3)
  })

  test('should give the strongest setting at the highest step', () => {
    expect(byAmount(AMOUNT_MAX, 3, 12)).toBe(12)
  })

  test('should run in a straight line between them', () => {
    expect(byAmount((AMOUNT_MIN + AMOUNT_MAX) / 2, 3, 12)).toBe(7.5)
  })

  test('should not go past either end', () => {
    expect(byAmount(AMOUNT_MIN - 50, 3, 12)).toBe(3)
    expect(byAmount(AMOUNT_MAX + 50, 3, 12)).toBe(12)
  })
})
