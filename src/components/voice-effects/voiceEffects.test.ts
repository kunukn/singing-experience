import { describe, expect, test } from 'vitest'

import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  byAmount,
  cartoonKeyShift,
  DEFAULT_AMOUNT,
  fileNameSuffix,
  isUnchanged,
  renderKey,
  retuneTranspose,
  SPEED_AS_SUNG,
  type EffectSettings,
} from './voiceEffects'

const AS_SUNG: EffectSettings = {
  effect: 'original',
  amount: DEFAULT_AMOUNT,
  room: 'none',
  roomAmount: DEFAULT_AMOUNT,
  isAutotuneOn: false,
  transpose: 0,
  fineTune: 0,
  isCartoonOn: false,
  voiceColour: 0,
  bass: 0,
  treble: 0,
  speed: SPEED_AS_SUNG,
  trim: null,
}

describe('byAmount', () => {
  /* A range of 3 to 12: the lowest step still gives 3, since there is no
   * "off" step on the slider */
  test('should run in a straight line from the lightest to the strongest setting', () => {
    expect(byAmount(AMOUNT_MIN, 3, 12)).toBe(3)
    expect(byAmount((AMOUNT_MIN + AMOUNT_MAX) / 2, 3, 12)).toBe(7.5)
    expect(byAmount(AMOUNT_MAX, 3, 12)).toBe(12)
  })

  test('should not go past either end', () => {
    expect(byAmount(AMOUNT_MIN - 50, 3, 12)).toBe(3)
    expect(byAmount(AMOUNT_MAX + 50, 3, 12)).toBe(12)
  })
})

describe('tone', () => {
  test('should leave the take as sung only when bass and treble are flat in the singer own voice', () => {
    expect(isUnchanged(AS_SUNG)).toBe(true)
    expect(isUnchanged({ ...AS_SUNG, bass: 3 })).toBe(false)
    expect(isUnchanged({ ...AS_SUNG, treble: -3 })).toBe(false)
    expect(isUnchanged({ ...AS_SUNG, voiceColour: -1 })).toBe(false)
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
      fileNameSuffix({ ...AS_SUNG, effect: 'choir', bass: 6, treble: -3 }),
    ).toBe('bassup6-trebledown3-choir')
  })
})

describe('speed', () => {
  test('should leave the take as sung only at the speed sung', () => {
    expect(isUnchanged({ ...AS_SUNG, speed: 75 })).toBe(false)
  })

  test('should keep a render for each speed apart', () => {
    expect(renderKey({ ...AS_SUNG, speed: 75 })).not.toBe(renderKey(AS_SUNG))
    expect(renderKey({ ...AS_SUNG, speed: 75 })).not.toBe(
      renderKey({ ...AS_SUNG, speed: 150 }),
    )
  })

  test('should name a changed speed in the download, after the tone', () => {
    expect(
      fileNameSuffix({ ...AS_SUNG, effect: 'choir', bass: 6, speed: 150 }),
    ).toBe('bassup6-speed150-choir')
    expect(fileNameSuffix({ ...AS_SUNG, effect: 'choir' })).toBe('choir')
  })
})

describe('room', () => {
  test('should change the sound with a room on Original', () => {
    expect(isUnchanged({ ...AS_SUNG, room: 'echo' })).toBe(false)
  })

  test('should keep a render for each room and its amount, but not for the amount of no room', () => {
    const louder = DEFAULT_AMOUNT + 10

    expect(renderKey({ ...AS_SUNG, room: 'hall' })).not.toBe(
      renderKey({ ...AS_SUNG, room: 'shower' }),
    )
    expect(renderKey({ ...AS_SUNG, room: 'hall' })).not.toBe(
      renderKey({ ...AS_SUNG, room: 'hall', roomAmount: louder }),
    )
    expect(renderKey({ ...AS_SUNG, roomAmount: louder })).toBe(
      renderKey(AS_SUNG),
    )
  })

  test('should name the room after the effect in the download', () => {
    expect(fileNameSuffix({ ...AS_SUNG, effect: 'choir', room: 'hall' })).toBe(
      'choir-hall',
    )
    expect(fileNameSuffix({ ...AS_SUNG, room: 'echo' })).toBe('echo')
  })
})

describe('Voice', () => {
  /* On a sung note the passes add up to the key in pitch and to the key
   * plus Voice in vowels: retune + key shift + Voice = key */
  test.each([
    { transpose: 0, isCartoonOn: false, retune: -2, keyShift: 0 },
    { transpose: 3, isCartoonOn: false, retune: 1, keyShift: 0 },
    { transpose: 3, isCartoonOn: true, retune: -2, keyShift: 3 },
  ])(
    'should split Voice +2 with key $transpose, cartoon $isCartoonOn into retune $retune and key shift $keyShift',
    ({ transpose, isCartoonOn, retune, keyShift }) => {
      const settings = { ...AS_SUNG, transpose, isCartoonOn, voiceColour: 2 }

      expect(retuneTranspose(settings)).toBe(retune)
      expect(cartoonKeyShift(settings)).toBe(keyShift)
      expect(retune + keyShift + settings.voiceColour).toBe(transpose)
    },
  )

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

describe('Fine tune', () => {
  /* It moves the pitch with the key, whichever pass that takes */
  test.each([
    { isCartoonOn: false, retune: 2.68, keyShift: 0 },
    { isCartoonOn: true, retune: 0, keyShift: 2.68 },
  ])(
    'should move key +3 on to $retune retuned and $keyShift shifted, 32 cents down with cartoon $isCartoonOn',
    ({ isCartoonOn, retune, keyShift }) => {
      const settings = { ...AS_SUNG, transpose: 3, fineTune: -32, isCartoonOn }

      expect(retuneTranspose(settings)).toBeCloseTo(retune)
      expect(cartoonKeyShift(settings)).toBeCloseTo(keyShift)
    },
  )

  test('should change the take on its own, in the key sung', () => {
    expect(isUnchanged({ ...AS_SUNG, fineTune: 1 })).toBe(false)
  })

  test('should name the cents in the download, and Cartoon voice when it moves them', () => {
    expect(fileNameSuffix({ ...AS_SUNG, fineTune: -32 })).toBe('tunedown32')
    expect(fileNameSuffix({ ...AS_SUNG, fineTune: 5, isCartoonOn: true })).toBe(
      'cartoon-tuneup5',
    )
  })
})

/* A cached render is played under the name of the settings that rendered
 * it, so a shared key with a different name would download misnamed */
/* A key up with 50 cents down sounds like the key sung with 50 cents up */
test('should give settings that share a render the same download name', () => {
  const nameByKey = new Map<string, string | undefined>()
  for (const isCartoonOn of [false, true])
    for (const transpose of [-3, 0, 1, 2, 3])
      for (const fineTune of [-50, 0, 50])
        for (const voiceColour of [-3, 0, 2])
          for (const isAutotuneOn of [false, true]) {
            const settings = {
              ...AS_SUNG,
              effect: 'choir' as const,
              isCartoonOn,
              transpose,
              fineTune,
              voiceColour,
              isAutotuneOn,
            }
            const key = renderKey(settings)
            const name = fileNameSuffix(settings)
            if (nameByKey.has(key)) expect(nameByKey.get(key)).toBe(name)
            nameByKey.set(key, name)
          }
})
