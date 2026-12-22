import { OWN_VOICE_TRANSPOSE_LIMIT } from '@/components/voice-effects/voiceEffects'

/* How far the key slider goes either way: past it the voice turns rough, and
 * the shifts up to an octave are mostly nearer ones with an octave between */
export const TRACK_KEY_LIMIT = OWN_VOICE_TRANSPOSE_LIMIT
/* Rougher still, but the one shift that is never out of key: every note keeps
 * its name. So it has its own buttons. */
export const OCTAVE = 12

export function isAllowedTranspose(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (Math.abs(value as number) <= TRACK_KEY_LIMIT ||
      Math.abs(value as number) === OCTAVE)
  )
}

/* On the slider's scale, where an octave sits at the end */
export function toSliderKey(transpose: number): number {
  return Math.min(TRACK_KEY_LIMIT, Math.max(-TRACK_KEY_LIMIT, transpose))
}
