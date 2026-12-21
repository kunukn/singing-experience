import { describe, expect, test } from 'vitest'
import { CLEAN_CENTS, OFF_CENTS } from '@/utils/pitchColors'
import {
  HIT_NOTE_MS,
  createVoiceTrail,
  easeToward,
  hitNoteScale,
  lineThickness,
  voiceStrength,
  waveAmplitude,
  wavelengthForMidi,
} from './singToneEffects'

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

describe('hitNoteScale', () => {
  test('keeps the note whole at first and gone at the end', () => {
    expect(hitNoteScale(0)).toBe(1)
    expect(hitNoteScale(HIT_NOTE_MS / 2)).toBe(1)
    expect(hitNoteScale(HIT_NOTE_MS)).toBe(0)
    expect(hitNoteScale(HIT_NOTE_MS + 500)).toBe(0)
  })
})
