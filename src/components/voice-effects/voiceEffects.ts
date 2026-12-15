/* The effects a singer can pick, one at a time, in the order they're shown */
export const VOICE_EFFECTS = [
  'original',
  'echo',
  'hall',
  'shower',
  'studio',
  'choir',
  'vibrato',
  'tremolo',
  'flanger',
  'telephone',
  'megaphone',
  'lofi',
  'distortion',
  'robot',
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

/* How far the whole take moves, in semitones: an octave either way. A
 * cartoon voice has its fun at the far ends. Keeping the singer's own voice
 * sounds best within about a fifth: further down, the retune's grains are
 * laid so far apart they barely overlap and the voice turns buzzy; further up
 * it starts to sound metallic. */
export const TRANSPOSE_MIN = -12
export const TRANSPOSE_MAX = 12
/* Past this many semitones either way, keeping the singer's own voice starts
 * to sound buzzy or metallic, and the singer is pointed to Cartoon voice */
export const OWN_VOICE_TRANSPOSE_LIMIT = 7

/* One tap to a cartoon voice: each sets the key and turns Cartoon voice on,
 * and is forgotten after, so moving the slider on is no conflict. Far enough
 * from the key sung that the vowels clearly move, unlike a plain key change. */
export const KEY_PRESETS = [
  { name: 'chipmunk', transpose: 8 },
  { name: 'monster', transpose: -8 },
] as const

/* Bass and treble, in dB: cut or boost, flat in the middle like a stereo's
 * tone knobs. ±12 dB is plenty for a voice, and 3 dB steps are each easy to
 * hear. */
export const TONE_MIN = -12
export const TONE_MAX = 12
export const TONE_STEP = 3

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
  /* How the key moves: the vowels move with it, a chipmunk or a monster, or
   * (off) the singer keeps their own voice */
  isCartoonOn: boolean
  /* dB, 0 leaves it as sung */
  bass: number
  treble: number
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* Bass and treble, which go on before any effect, Original included */
export type Tone = Pick<EffectSettings, 'bass' | 'treble'>

/* The raw take as it was sung: nothing to render. */
export function isUnchanged({
  effect,
  isAutotuneOn,
  transpose,
  bass,
  treble,
  trim,
}: EffectSettings): boolean {
  return (
    effect === 'original' &&
    !isAutotuneOn &&
    transpose === 0 &&
    bass === 0 &&
    treble === 0 &&
    trim === null
  )
}

/* A cartoon key change, done with the cartoon shifter after the retune */
export function isCartoonShift({ transpose, isCartoonOn }: EffectSettings) {
  return isCartoonOn && transpose !== 0
}

/* The semitones the retune moves the take: all of the key change, unless the
 * cartoon shifter does it */
export function retuneTranspose(settings: EffectSettings): number {
  return settings.isCartoonOn ? 0 : settings.transpose
}

/* Autotune and a voice-keeping key change are one pass over the take, both
 * moving its pitch */
export function isRetuned(settings: EffectSettings) {
  return settings.isAutotuneOn || retuneTranspose(settings) !== 0
}

/* For file names: up3, down5; with a prefix, bassup6, trebledown3 */
function stepName(steps: number, prefix = ''): string | null {
  if (steps === 0) return null

  return steps > 0 ? `${prefix}up${steps}` : `${prefix}down${-steps}`
}

/* One cache entry per distinct sound. Amount means nothing to Original, and
 * Cartoon voice nothing to the key sung. */
export function renderKey(settings: EffectSettings): string {
  const amount = settings.effect === 'original' ? 0 : settings.amount
  const trim = settings.trim
    ? `${settings.trim.startMs}-${settings.trim.endMs}`
    : 'whole'

  return [
    settings.isAutotuneOn ? 'autotune' : 'plain',
    isCartoonShift(settings) ? 'cartoon' : 'voice',
    settings.transpose,
    settings.bass,
    settings.treble,
    settings.effect,
    amount,
    trim,
  ]
    .map(String)
    .join('|')
}

/* For download names:
 * voice-recording-…-autotune-cartoon-up8-bassup6-echo.wav */
export function fileNameSuffix(settings: EffectSettings): string | undefined {
  const parts = [
    settings.isAutotuneOn ? 'autotune' : null,
    isCartoonShift(settings) ? 'cartoon' : null,
    stepName(settings.transpose),
    stepName(settings.bass, 'bass'),
    stepName(settings.treble, 'treble'),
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
