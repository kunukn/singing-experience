/* The effects a singer can pick, one at a time, in the order they're shown */
export const VOICE_EFFECTS = [
  'original',
  'echo',
  'hall',
  'choir',
  'telephone',
  'robot',
  'chipmunk',
  'monster',
  'underwater',
] as const

export type VoiceEffect = (typeof VOICE_EFFECTS)[number]

/* How strong the effect is, 10–100, shown as a level from 1 to 10. There is
 * no 0: the lowest step is the effect's lightest setting, which still sounds,
 * and Original is the way to turn the effect off. Steps of 10 so a render is
 * reused when the slider comes back to a value it had. */
export const AMOUNT_MIN = 10
export const AMOUNT_MAX = 100
export const AMOUNT_STEP = 10
/* One step above the lightest: a first echo should sound like a karaoke room,
 * not a canyon. Singers slide up for more. */
export const DEFAULT_AMOUNT = AMOUNT_MIN + AMOUNT_STEP

/* How far the whole take moves, in semitones, keeping the singer's own voice.
 * A fifth either way already reaches every key. Further down, the retune's
 * grains are laid so far apart they barely overlap and the voice turns buzzy;
 * further up it starts to sound metallic. */
export const TRANSPOSE_MIN = -7
export const TRANSPOSE_MAX = 7

/* The part of the take to keep, in ms from its start. */
export type TrimWindow = { startMs: number; endMs: number }

/* The trim handles move a tenth of a second at a time */
export const TRIM_STEP_MS = 100
/* The shortest part a singer can keep, so the handles never meet */
export const MIN_TRIM_MS = 500

export type EffectSettings = {
  effect: VoiceEffect
  amount: number
  isAutotuneOn: boolean
  /* Semitones up (positive) or down (negative); 0 keeps the key sung */
  transpose: number
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* The raw take as it was sung: nothing to render. */
export function isUnchanged({
  effect,
  isAutotuneOn,
  transpose,
  trim,
}: EffectSettings): boolean {
  return (
    effect === 'original' && !isAutotuneOn && transpose === 0 && trim === null
  )
}

/* Autotune and transpose are one pass over the take, both moving its pitch */
export function isRetuned({ isAutotuneOn, transpose }: EffectSettings) {
  return isAutotuneOn || transpose !== 0
}

/* For file names: up3, down5 */
function transposeName(transpose: number): string | null {
  if (transpose === 0) return null

  return transpose > 0 ? `up${transpose}` : `down${-transpose}`
}

/* One cache entry per distinct sound. Amount means nothing to Original. */
export function renderKey(settings: EffectSettings): string {
  const amount = settings.effect === 'original' ? 0 : settings.amount
  const trim = settings.trim
    ? `${settings.trim.startMs}-${settings.trim.endMs}`
    : 'whole'

  return [
    settings.isAutotuneOn ? 'autotune' : 'plain',
    settings.transpose,
    settings.effect,
    amount,
    trim,
  ]
    .map(String)
    .join('|')
}

/* For download names: voice-recording-…-autotune-up3-echo.wav */
export function fileNameSuffix(settings: EffectSettings): string | undefined {
  const parts = [
    settings.isAutotuneOn ? 'autotune' : null,
    transposeName(settings.transpose),
    settings.effect === 'original' ? null : settings.effect,
  ].filter((part) => part !== null)

  return parts.length > 0 ? parts.join('-') : undefined
}

/* Linear from `from` at the lowest amount to `to` at the highest. */
export function byAmount(amount: number, from: number, to: number): number {
  const fraction = Math.min(
    1,
    Math.max(0, (amount - AMOUNT_MIN) / (AMOUNT_MAX - AMOUNT_MIN)),
  )

  return from + (to - from) * fraction
}
