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

/* How strong the effect is, 0–100. Steps of 10 so a render is reused when the
 * slider comes back to a value it had. */
export const AMOUNT_MIN = 0
export const AMOUNT_MAX = 100
export const AMOUNT_STEP = 10
/* Starts at the lightest touch above nothing: a first echo should sound like
 * a karaoke room, not a canyon. Singers slide up for more. */
export const DEFAULT_AMOUNT = AMOUNT_MIN + AMOUNT_STEP

export type EffectSettings = {
  effect: VoiceEffect
  amount: number
  isAutotuneOn: boolean
}

/* The raw take as it was sung: nothing to render. */
export function isUnchanged({ effect, isAutotuneOn }: EffectSettings): boolean {
  return effect === 'original' && !isAutotuneOn
}

/* One cache entry per distinct sound. Amount means nothing to Original. */
export function renderKey(settings: EffectSettings): string {
  const amount = settings.effect === 'original' ? 0 : settings.amount

  return [settings.isAutotuneOn ? 'autotune' : 'plain', settings.effect, amount]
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

/* Linear from `from` at amount 0 to `to` at amount 100. */
export function byAmount(amount: number, from: number, to: number): number {
  const fraction = Math.min(1, Math.max(0, amount / AMOUNT_MAX))

  return from + (to - from) * fraction
}
