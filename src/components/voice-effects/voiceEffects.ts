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
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* The raw take as it was sung: nothing to render. */
export function isUnchanged({
  effect,
  isAutotuneOn,
  trim,
}: EffectSettings): boolean {
  return effect === 'original' && !isAutotuneOn && trim === null
}

/* One cache entry per distinct sound. Amount means nothing to Original. */
export function renderKey(settings: EffectSettings): string {
  const amount = settings.effect === 'original' ? 0 : settings.amount
  const trim = settings.trim
    ? `${settings.trim.startMs}-${settings.trim.endMs}`
    : 'whole'

  return [
    settings.isAutotuneOn ? 'autotune' : 'plain',
    settings.effect,
    amount,
    trim,
  ]
    .map(String)
    .join('|')
}

/* For download names: voice-recording-…-autotune-echo.wav */
export function fileNameSuffix(settings: EffectSettings): string | undefined {
  const parts = [
    settings.isAutotuneOn ? 'autotune' : null,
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
