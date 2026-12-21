/*
 * The numbers behind the chart's animations: the singer's sound wave and the
 * send-off of a note that was just matched. Pure, so the chart is left with
 * drawing only. Visual only: nothing here reaches the scoring.
 */
import { TOO_QUIET_DB } from '@/components/song-analyser/voiceVolume'
import { CLEAN_CENTS, OFF_CENTS } from '@/utils/pitchColors'

/* px — one wave at the bottom and at the top of the chart's range. Real sound
 * waves halve per octave, which would turn the widest range into a blur, so
 * the length only runs evenly between these two. */
const WAVELENGTH_LOW_PX = 90
const WAVELENGTH_HIGH_PX = 28

/* px — peak height of the wave. Height on the chart means pitch, so even the
 * restless wave stays about as low as the singer's dot is tall. */
const AMPLITUDE_RESTLESS_PX = 5
const AMPLITUDE_CALM_PX = 1.5

/* dB — a voice this strong draws the line at its thickest. The thin end is the
 * app's "too quiet". */
const STRONG_VOICE_DB = -15
/* px — thickness of the line for a whisper and for a strong voice. */
const THICKNESS_SOFT_PX = 1.5
const THICKNESS_LOUD_PX = 9
/* px — how much a strong voice adds to the singer's dot. */
export const DOT_SWELL_PX = 3

/* ms — how quickly the wave follows a new pitch or settles once in tune. */
export const WAVE_EASE_MS = 140
/* ms — loudness is followed more closely: a swell should show as it is sung. */
export const LOUDNESS_EASE_MS = 50
/* px per ms — how fast what the singer does runs out along the line: about
 * half a second from the dot to the edge of a phone. */
const TRAIL_SPEED = 0.35
/* ms — older than this has run off even the widest chart. */
const TRAIL_MAX_AGE_MS = 2500
/* ms — one full wave passes a fixed point. */
export const WAVE_PERIOD_MS = 700

/* ms — how long a matched note stays, smiling, after the next one has
 * appeared, and the last part of it, spent shrinking away. Gone before the
 * singer's next turn: the mic ignores them for DEAF_PERIOD_MS (1500) while the
 * next tone plays. */
export const HIT_NOTE_MS = 1400
const HIT_NOTE_SHRINK_MS = 200

/** Length of the singer's wave: long for a low note, short for a high one. */
export function wavelengthForMidi(
  midi: number,
  midiMin: number,
  midiMax: number,
): number {
  const ratio = (midi - midiMin) / (midiMax - midiMin)
  const clamped = Math.max(0, Math.min(1, ratio))

  return WAVELENGTH_LOW_PX + (WAVELENGTH_HIGH_PX - WAVELENGTH_LOW_PX) * clamped
}

/**
 * Height of the singer's wave, `centsOff` the note in either direction: calm
 * while clean, then growing evenly until the pitch is clearly off. The same
 * tiers as the line's colour, so the two change together.
 */
export function waveAmplitude(centsOff: number): number {
  const ratio = (Math.abs(centsOff) - CLEAN_CENTS) / (OFF_CENTS - CLEAN_CENTS)
  const clamped = Math.max(0, Math.min(1, ratio))

  return (
    AMPLITUDE_CALM_PX + (AMPLITUDE_RESTLESS_PX - AMPLITUDE_CALM_PX) * clamped
  )
}

/** 0 for a voice that is too quiet, 1 for a strong one; `rms` is 0–1. */
export function voiceStrength(rms: number): number {
  if (rms <= 0) return 0

  const levelDb = 20 * Math.log10(rms)
  const ratio = (levelDb - TOO_QUIET_DB) / (STRONG_VOICE_DB - TOO_QUIET_DB)

  return Math.max(0, Math.min(1, ratio))
}

export function lineThickness(strength: number): number {
  return THICKNESS_SOFT_PX + (THICKNESS_LOUD_PX - THICKNESS_SOFT_PX) * strength
}

export type VoiceShape = { amplitude: number; thickness: number }

/* Where the voice hasn't reached yet: a thin, flat line */
const SILENT_SHAPE: VoiceShape = {
  amplitude: 0,
  thickness: THICKNESS_SOFT_PX,
}

/**
 * What the voice did over the last moments. Each frame's shape starts at the
 * singer's dot and runs outward, so a swell or a wobble rolls along the line
 * instead of changing all of it at once.
 */
export function createVoiceTrail() {
  /* Oldest first */
  let frames: (VoiceShape & { at: number })[] = []

  function push(shape: VoiceShape, now: number) {
    frames.push(Object.assign({ at: now }, shape))
    if (frames[0].at < now - TRAIL_MAX_AGE_MS) {
      frames = frames.filter((frame) => frame.at >= now - TRAIL_MAX_AGE_MS)
    }
  }

  /* The shape that has reached `distance` px from the dot by `now` */
  function shapeAt(distance: number, now: number): VoiceShape {
    const leftDotAt = now - distance / TRAIL_SPEED

    return frames.findLast((frame) => frame.at <= leftDotAt) ?? SILENT_SHAPE
  }

  return { push, shapeAt }
}

/**
 * Moves `current` toward `target` over the last `dtMs`. Based on elapsed time,
 * not frames, so it settles equally fast on a 60 Hz and a 120 Hz screen.
 */
export function easeToward(
  current: number,
  target: number,
  dtMs: number,
  easeMs = WAVE_EASE_MS,
): number {
  return current + (target - current) * (1 - Math.exp(-dtMs / easeMs))
}

/** Size of a matched note, `elapsedMs` after the match: 1, then down to 0. */
export function hitNoteScale(elapsedMs: number): number {
  const remainingMs = HIT_NOTE_MS - elapsedMs

  return Math.max(0, Math.min(1, remainingMs / HIT_NOTE_SHRINK_MS))
}
