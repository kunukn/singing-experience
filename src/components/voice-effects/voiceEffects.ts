/* The effects a singer can pick, one at a time, in the order they're shown.
 * Two of them at once mostly clash: both narrow or clip the voice, or both
 * move it. A room is the one thing that adds to any of them, so it has its
 * own pick (ROOMS). */
export const VOICE_EFFECTS = [
  'original',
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

/* Where the voice rings on, picked on top of the effect: choir in a big
 * hall, rock with an echo. One at a time, as two rooms only blur together. */
export const ROOMS = ['none', 'echo', 'hall', 'shower'] as const

export type Room = (typeof ROOMS)[number]

/* Effects that are how the listener hears the voice, not how it is sung: the
 * room goes before them, as a phone call or an old record carries the room
 * the singer was in. Elsewhere the room comes last, so a megaphone rings
 * through a hall. */
export const LISTENER_SIDE_EFFECTS: readonly VoiceEffect[] = [
  'telephone',
  'lofi',
  'underwater',
]

/* How strong the effect is, 10–100, shown as a level from 1 to 10. There is
 * no 0: the lowest step is the effect's lightest setting, which still sounds,
 * and Original is the way to turn the effect off. Steps of 10 so a render is
 * reused when the slider comes back to a value it had. */
export const AMOUNT_MIN = 10
export const AMOUNT_MAX = 100
export const AMOUNT_STEP = 10
/* Marked on the How much sliders: the ends and about halfway, as levels 1, 5
 * and 10. Ten levels have no middle stop, so 5 stands in for it. */
export const AMOUNT_LANDMARKS = [AMOUNT_MIN, 50, AMOUNT_MAX] as const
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
/* Marked on the Key slider, so the key as sung, a fifth either way and the
 * ends, an octave, can be found without counting ticks. The fifth is also as
 * far as the singer's own voice goes before it is pointed to Cartoon voice.
 * No fourth: two semitones from the fifth, the labels run together on a
 * phone. */
export const TRANSPOSE_LANDMARKS = [
  TRANSPOSE_MIN,
  -OWN_VOICE_TRANSPOSE_LIMIT,
  0,
  OWN_VOICE_TRANSPOSE_LIMIT,
  TRANSPOSE_MAX,
] as const

/* Less than a semitone, on top of the key, in cents (100 to a semitone): half
 * a semitone either way, so with the key every pitch can be reached. Records
 * sit this far off when the tape ran slow, or were tuned to 432 Hz. Whole
 * cents, so a cache key never holds a float. */
export const FINE_TUNE_MIN = -50
export const FINE_TUNE_MAX = 50
/* A tick every 10 cents: one per cent would run together */
export const FINE_TUNE_TICK_STEP = 10
/* Marked on the Fine tune slider: the ends and the tuning as sung */
export const FINE_TUNE_LANDMARKS = [FINE_TUNE_MIN, 0, FINE_TUNE_MAX] as const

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

/* How far Voice moves the vowels, in semitones, keeping the note: lighter
 * (up) or heavier (down). Past about 4 the voice stops sounding like a
 * lighter or heavier you and starts to sound like a cartoon. */
export const VOICE_COLOUR_MIN = -4
export const VOICE_COLOUR_MAX = 4

/* How fast the take plays, in percent of as sung, keeping the pitch: half
 * speed to learn a run, double to hear a long take through. Whole percents in
 * quarter steps, so a cache key never holds a float and a render is reused
 * when the slider comes back. Past these ends the stretch's grains repeat or
 * skip so much the voice turns phasey. */
export const SPEED_MIN = 50
export const SPEED_MAX = 200
export const SPEED_STEP = 25
export const SPEED_AS_SUNG = 100
/* Marked on the Speed slider: half, as sung and double */
export const SPEED_LANDMARKS = [SPEED_MIN, SPEED_AS_SUNG, SPEED_MAX] as const

/* The part of the take to keep, in ms from its start. */
export type TrimWindow = { startMs: number; endMs: number }

/* The trim handles move a tenth of a second at a time */
export const TRIM_STEP_MS = 100
/* The shortest part a singer can keep, so the handles never meet */
export const MIN_TRIM_MS = 500

export type EffectSettings = {
  effect: VoiceEffect
  amount: number
  room: Room
  /* How strong the room is, on the same scale as amount */
  roomAmount: number
  isAutotuneOn: boolean
  /* Semitones up (positive) or down (negative); 0 keeps the key sung */
  transpose: number
  /* Cents on top of the key, sharper (positive) or flatter (negative) */
  fineTune: number
  /* How the key moves: the vowels move with it, a chipmunk or a monster, or
   * (off) the singer keeps their own voice */
  isCartoonOn: boolean
  /* Semitones the vowels move, keeping the note: up is lighter, down is
   * heavier; 0 is the singer's own voice */
  voiceColour: number
  /* dB, 0 leaves it as sung */
  bass: number
  treble: number
  /* Percent of the speed sung, the pitch kept; 100 plays it as sung */
  speed: number
  /* null keeps the whole take */
  trim: TrimWindow | null
}

/* Bass and treble, which go on before any effect, Original included */
export type Tone = Pick<EffectSettings, 'bass' | 'treble'>

/* Every sound setting back to the take as sung, for "Back to original".
 * The trim stays: it picks the part to work on, not how it sounds. */
export const SOUND_AS_SUNG = {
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
} as const satisfies Omit<EffectSettings, 'trim'>

/* The raw take as it was sung: nothing to render. */
export function isUnchanged({
  effect,
  room,
  isAutotuneOn,
  transpose,
  fineTune,
  voiceColour,
  bass,
  treble,
  speed,
  trim,
}: EffectSettings): boolean {
  return (
    effect === 'original' &&
    room === 'none' &&
    !isAutotuneOn &&
    transpose === 0 &&
    fineTune === 0 &&
    voiceColour === 0 &&
    bass === 0 &&
    treble === 0 &&
    speed === SPEED_AS_SUNG &&
    trim === null
  )
}

/*
 * The take's pitch moves in two passes: the retune moves only the pitch, the
 * cartoon shifter moves the pitch and the vowels together. A key change uses
 * one of them, as Cartoon voice says. Voice uses both, in opposite
 * directions: the cartoon shifter moves pitch and vowels up by `voiceColour`
 * and the retune takes the pitch back down, so only the vowels have moved.
 * The retune only moves sung notes, so the shifter's Voice part follows it
 * there (see planCartoonShift).
 */

type PitchSettings = Pick<
  EffectSettings,
  'transpose' | 'fineTune' | 'isCartoonOn' | 'voiceColour'
>

/* Summed in whole cents before the division, so settings that move the pitch
 * equally far give the very same number */
function toSemitones(semitones: number, cents: number): number {
  return (semitones * 100 + cents) / 100
}

/* The semitones the cartoon shifter moves all of the take, after the
 * retune; Voice comes on top, on sung notes only */
export function cartoonKeyShift(settings: PitchSettings): number {
  return settings.isCartoonOn
    ? toSemitones(settings.transpose, settings.fineTune)
    : 0
}

export function isCartoonShift(settings: PitchSettings) {
  return cartoonKeyShift(settings) !== 0 || settings.voiceColour !== 0
}

/* The semitones the retune moves the take, keeping the vowels */
export function retuneTranspose(settings: PitchSettings): number {
  const { transpose, fineTune, isCartoonOn, voiceColour } = settings

  return toSemitones(
    (isCartoonOn ? 0 : transpose) - voiceColour,
    isCartoonOn ? 0 : fineTune,
  )
}

/* A key change that moves the vowels too: a chipmunk or a monster */
function isCartoonKey(settings: EffectSettings) {
  return cartoonKeyShift(settings) !== 0
}

/* Autotune and a voice-keeping key change are one pass over the take, both
 * moving its pitch */
export function isRetuned(settings: EffectSettings) {
  return settings.isAutotuneOn || retuneTranspose(settings) !== 0
}

/* For file names: up3, down5; with a prefix, tunedown32, bassup6 */
function stepName(steps: number, prefix = ''): string | null {
  if (steps === 0) return null

  return steps > 0 ? `${prefix}up${steps}` : `${prefix}down${-steps}`
}

/* One cache entry per distinct sound. Amount means nothing to Original, nor
 * room amount to no room, and Cartoon voice nothing to the key sung: the
 * retune, the cartoon key shift and Voice say all the pitch passes do. A
 * cached render keeps its download name, so two settings may share a key
 * only if they share a name too: Fine tune has its own part, as a key up
 * with 50 cents down sounds like the key sung with 50 cents up. */
export function renderKey(settings: EffectSettings): string {
  const amount = settings.effect === 'original' ? 0 : settings.amount
  const roomAmount = settings.room === 'none' ? 0 : settings.roomAmount
  const trim = settings.trim
    ? `${settings.trim.startMs}-${settings.trim.endMs}`
    : 'whole'

  return [
    settings.isAutotuneOn ? 'autotune' : 'plain',
    retuneTranspose(settings),
    cartoonKeyShift(settings),
    settings.fineTune,
    settings.voiceColour,
    settings.bass,
    settings.treble,
    settings.speed,
    settings.effect,
    amount,
    settings.room,
    roomAmount,
    trim,
  ]
    .map(String)
    .join('|')
}

/* For file names: lighter2, heavier3 */
function voiceColourName(voiceColour: number): string | null {
  if (voiceColour === 0) return null

  return voiceColour > 0 ? `lighter${voiceColour}` : `heavier${-voiceColour}`
}

/* For download names:
 * voice-recording-…-autotune-cartoon-up8-tunedown32-lighter2-bassup6-speed75-choir-hall.wav */
export function fileNameSuffix(settings: EffectSettings): string | undefined {
  const parts = [
    settings.isAutotuneOn ? 'autotune' : null,
    isCartoonKey(settings) ? 'cartoon' : null,
    stepName(settings.transpose),
    stepName(settings.fineTune, 'tune'),
    voiceColourName(settings.voiceColour),
    stepName(settings.bass, 'bass'),
    stepName(settings.treble, 'treble'),
    settings.speed === SPEED_AS_SUNG ? null : `speed${settings.speed}`,
    settings.effect === 'original' ? null : settings.effect,
    settings.room === 'none' ? null : settings.room,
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
