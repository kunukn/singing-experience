import { describe, expect, test } from 'vitest'

import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  byAmount,
  cartoonShift,
  DEFAULT_AMOUNT,
  fileNameSuffix,
  isUnchanged,
  renderKey,
  retuneTranspose,
  type EffectSettings,
} from './voiceEffects'

const AS_SUNG: EffectSettings = {
  effect: 'original',
  amount: DEFAULT_AMOUNT,
  isAutotuneOn: false,
  transpose: 0,
  isCartoonOn: false,
  voiceColour: 0,
  bass: 0,
  treble: 0,
  trim: null,
}

describe('byAmount', () => {
  /* A range of 3 to 12: the lowest step still gives 3, since there is no
   * "off" step on the slider */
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

describe('tone', () => {
  test('should leave the take as sung only when bass and treble are flat', () => {
    expect(isUnchanged(AS_SUNG)).toBe(true)
    expect(isUnchanged({ ...AS_SUNG, bass: 3 })).toBe(false)
    expect(isUnchanged({ ...AS_SUNG, treble: -3 })).toBe(false)
  })

  test('should keep a render for each bass and treble apart', () => {
    const keys = new Set(
      [
        AS_SUNG,
        { ...AS_SUNG, bass: 3 },
        { ...AS_SUNG, treble: 3 },
        { ...AS_SUNG, bass: 3, treble: 3 },
      ].map(renderKey),
    )

    expect(keys.size).toBe(4)
  })

  test('should name the bass and treble in the download', () => {
    expect(
      fileNameSuffix({ ...AS_SUNG, effect: 'echo', bass: 6, treble: -3 }),
    ).toBe('bassup6-trebledown3-echo')
  })
})

describe('Voice', () => {
  /* Whatever moves, the two passes add up to the key in pitch and to the
   * key plus Voice in vowels */
  test.each([
    { transpose: 0, isCartoonOn: false, retune: -2, shift: 2 },
    { transpose: 3, isCartoonOn: false, retune: 1, shift: 2 },
    { transpose: 3, isCartoonOn: true, retune: -2, shift: 5 },
  ])(
    'should split Voice +2 with key $transpose, cartoon $isCartoonOn into retune $retune and shift $shift',
    ({ transpose, isCartoonOn, retune, shift }) => {
      const settings = { ...AS_SUNG, transpose, isCartoonOn, voiceColour: 2 }

      expect(retuneTranspose(settings)).toBe(retune)
      expect(cartoonShift(settings)).toBe(shift)
    },
  )

  test('should leave the take as sung only in the singer own voice', () => {
    expect(isUnchanged({ ...AS_SUNG, voiceColour: -1 })).toBe(false)
  })

  test('should keep Cartoon voice apart when it changes the sound, and not when it cannot', () => {
    const voice = { ...AS_SUNG, voiceColour: 2 }

    expect(renderKey({ ...voice, transpose: 3, isCartoonOn: true })).not.toBe(
      renderKey({ ...voice, transpose: 3 }),
    )
    expect(renderKey({ ...voice, isCartoonOn: true })).toBe(renderKey(voice))
  })

  test('should name Voice in the download, and not as a cartoon key', () => {
    expect(fileNameSuffix({ ...AS_SUNG, voiceColour: 2 })).toBe('lighter2')
    expect(fileNameSuffix({ ...AS_SUNG, voiceColour: -3, transpose: 2 })).toBe(
      'up2-heavier3',
    )
  })
})
