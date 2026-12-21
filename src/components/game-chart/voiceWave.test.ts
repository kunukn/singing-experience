import { describe, expect, test } from 'vitest'
import { CLEAN_CENTS, OFF_CENTS } from '@/utils/pitchColors'
import {
  createVoiceTrail,
  createVoiceWave,
  easeToward,
  lineThickness,
  voiceStrength,
  waveAmplitude,
  wavelengthForMidi,
} from './voiceWave'

// Baritone, A2–A4
const LOW = 45
const HIGH = 69

describe('wavelengthForMidi', () => {
  test('gives a higher note a shorter wave', () => {
    const low = wavelengthForMidi(LOW, LOW, HIGH)
    const middle = wavelengthForMidi(57, LOW, HIGH)
    const high = wavelengthForMidi(HIGH, LOW, HIGH)

    expect(low).toBeGreaterThan(middle)
    expect(middle).toBeGreaterThan(high)
  })

  test('stays drawable for a voice far outside the range', () => {
    expect(wavelengthForMidi(LOW - 12, LOW, HIGH)).toBe(
      wavelengthForMidi(LOW, LOW, HIGH),
    )
    expect(wavelengthForMidi(HIGH + 24, LOW, HIGH)).toBeGreaterThan(0)
  })
})

describe('waveAmplitude', () => {
  const halfway = (CLEAN_CENTS + OFF_CENTS) / 2

  test('grows with the distance from the note', () => {
    expect(waveAmplitude(0)).toBeLessThan(waveAmplitude(halfway))
    expect(waveAmplitude(halfway)).toBeLessThan(waveAmplitude(OFF_CENTS))
  })

  test('is equally calm anywhere within the clean tier', () => {
    expect(waveAmplitude(CLEAN_CENTS)).toBe(waveAmplitude(0))
  })

  test('treats flat and sharp alike', () => {
    expect(waveAmplitude(-halfway)).toBe(waveAmplitude(halfway))
  })

  /* In a game the voice can be octaves away from the target */
  test('stops growing once clearly off', () => {
    expect(waveAmplitude(2400)).toBe(waveAmplitude(OFF_CENTS))
  })
})

describe('voiceStrength', () => {
  test('grows from a whisper to a strong voice', () => {
    // RMS 0.02 is -34 dB, 0.1 is -20 dB
    expect(voiceStrength(0.02)).toBeGreaterThan(0)
    expect(voiceStrength(0.1)).toBeGreaterThan(voiceStrength(0.02))
    expect(voiceStrength(1)).toBe(1)
  })

  test('is 0 in silence', () => {
    expect(voiceStrength(0)).toBe(0)
  })
})

describe('lineThickness', () => {
  test('draws a louder voice thicker, and a quiet one still visibly', () => {
    expect(lineThickness(0)).toBeGreaterThan(0)
    expect(lineThickness(1)).toBeGreaterThan(lineThickness(0))
  })
})

describe('createVoiceTrail', () => {
  const SOFT = { amplitude: 1, thickness: 2 }
  const LOUD = { amplitude: 5, thickness: 8 }

  test('shows the newest voice at the dot and older voice further out', () => {
    const trail = createVoiceTrail()
    trail.push(SOFT, 0)
    trail.push(LOUD, 200)

    expect(trail.shapeAt(0, 200)).toMatchObject(LOUD)
    // Has had 20 ms to travel: too short to be 50 px out
    expect(trail.shapeAt(50, 220)).toMatchObject(SOFT)
    expect(trail.shapeAt(50, 1000)).toMatchObject(LOUD)
  })

  test('is flat where the voice has not arrived yet', () => {
    const trail = createVoiceTrail()
    trail.push(LOUD, 0)

    expect(trail.shapeAt(300, 1).amplitude).toBe(0)
  })
})

describe('easeToward', () => {
  test('moves equally far on a 60 Hz and a 120 Hz screen', () => {
    const oneLongFrame = easeToward(0, 10, 16)
    const twoShortFrames = easeToward(easeToward(0, 10, 8), 10, 8)

    expect(twoShortFrames).toBeCloseTo(oneLongFrame, 10)
    expect(oneLongFrame).toBeGreaterThan(0)
    expect(oneLongFrame).toBeLessThan(10)
  })
})

describe('createVoiceWave', () => {
  const LOUD_VOICE = { wavelength: 40, amplitude: 5, level: 0.2 }

  /* Sings from `from` for 200 ms at 60 frames a second */
  function sing(wave: ReturnType<typeof createVoiceWave>, from: number) {
    let frame = wave.advance(LOUD_VOICE, from)
    for (let now = from; now <= from + 200; now += 16) {
      frame = wave.advance(LOUD_VOICE, now)
    }

    return frame
  }

  test('swells from silence as the voice comes in', () => {
    const wave = createVoiceWave()

    expect(wave.advance(LOUD_VOICE, 0).strength).toBe(0)
    expect(sing(wave, 0).strength).toBeGreaterThan(0.5)
  })

  test('carries on over a dropped reading but starts over after a pause', () => {
    const wave = createVoiceWave()
    sing(wave, 0)

    expect(wave.advance(LOUD_VOICE, 300).strength).toBeGreaterThan(0.5)
    expect(wave.advance(LOUD_VOICE, 2000).strength).toBe(0)
  })
})
