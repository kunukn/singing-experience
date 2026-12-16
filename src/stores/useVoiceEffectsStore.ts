import { useLocalStorage } from '@vueuse/core'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  deleteSavedEffectsTake,
  loadEffectsTake,
  saveEffectsTake,
  saveEffectsTrim,
} from '@/components/voice-effects/effectsTakePersistence'
import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  DEFAULT_AMOUNT,
  type EffectSettings,
  type Room,
  ROOMS,
  TONE_MAX,
  TONE_MIN,
  TONE_STEP,
  TRANSPOSE_MAX,
  TRANSPOSE_MIN,
  type TrimWindow,
  VOICE_COLOUR_MAX,
  VOICE_COLOUR_MIN,
  VOICE_EFFECTS,
  type VoiceEffect,
} from '@/components/voice-effects/voiceEffects'

/* A first take sounds like a karaoke room: no effect, with an echo */
const DEFAULT_EFFECT: VoiceEffect = 'original'
const DEFAULT_ROOM: Room = 'echo'

function isAmount(value: number) {
  return (
    Number.isFinite(value) &&
    value >= AMOUNT_MIN &&
    value <= AMOUNT_MAX &&
    value % AMOUNT_STEP === 0
  )
}

function isTranspose(value: number) {
  return (
    Number.isInteger(value) && value >= TRANSPOSE_MIN && value <= TRANSPOSE_MAX
  )
}

function isVoiceColour(value: number) {
  return (
    Number.isInteger(value) &&
    value >= VOICE_COLOUR_MIN &&
    value <= VOICE_COLOUR_MAX
  )
}

function isTone(value: number) {
  return (
    Number.isInteger(value) &&
    value >= TONE_MIN &&
    value <= TONE_MAX &&
    value % TONE_STEP === 0
  )
}

/*
 * Voice Effects' one take and the effect on it. The take and its trim live
 * in memory, so they survive moving around the app, and a copy is saved in
 * the background to survive reloads where the browser allows it and the
 * singer's Save recordings setting is on, as in useVoiceTakeStore. Saving is
 * never awaited: memory stays the source of truth.
 *
 * The effect, its amount, the room and its amount, autotune, the key and its Cartoon voice, Voice,
 * bass and treble, and "See your notes" are the singer's
 * choices, kept across takes, so they are stored as settings instead: a
 * reload keeps them whatever Save recordings says, and "Reset to defaults"
 * clears them.
 *
 * Shallow because a Blob has nothing to gain from a deep proxy.
 */
export const useVoiceEffectsStore = defineStore('voiceEffects', () => {
  const take = shallowRef<Take | null>(null)
  const effect = useLocalStorage<VoiceEffect>(
    'syng.voiceEffectsEffect',
    DEFAULT_EFFECT,
  )
  const amount = useLocalStorage('syng.voiceEffectsAmount', DEFAULT_AMOUNT)
  const room = useLocalStorage<Room>('syng.voiceEffectsRoom', DEFAULT_ROOM)
  const roomAmount = useLocalStorage(
    'syng.voiceEffectsRoomAmount',
    DEFAULT_AMOUNT,
  )
  const isAutotuneOn = useLocalStorage('syng.voiceEffectsAutotune', false)
  const transpose = useLocalStorage('syng.voiceEffectsTranspose', 0)
  const isCartoonOn = useLocalStorage('syng.voiceEffectsCartoon', false)
  const voiceColour = useLocalStorage('syng.voiceEffectsVoiceColour', 0)
  const bass = useLocalStorage('syng.voiceEffectsBass', 0)
  const treble = useLocalStorage('syng.voiceEffectsTreble', 0)
  /* Belongs to one take: a new take starts whole. */
  const trim = shallowRef<TrimWindow | null>(null)
  /* "See your notes" stays as the singer left it, across takes */
  const isNotesMapOpen = useLocalStorage('syng.voiceEffectsNotesMap', false)
  const { isSaveRecordingsEnabled } = useSettings()

  /* Echo, Big hall and Shower were effects before they became rooms: an
   * older build's pick moves over with its amount. A room's name is never
   * stored as the effect now, so this runs once. */
  const storedEffect: string = effect.value
  const savedRoom = ROOMS.find(
    (name) => name !== 'none' && name === storedEffect,
  )
  if (savedRoom) {
    room.value = savedRoom
    roomAmount.value = amount.value
    effect.value = DEFAULT_EFFECT
    amount.value = DEFAULT_AMOUNT
  }

  /* Heal a value persisted by an older or hand-edited build. */
  if (!VOICE_EFFECTS.includes(effect.value)) effect.value = DEFAULT_EFFECT
  if (!isAmount(amount.value)) amount.value = DEFAULT_AMOUNT
  if (!ROOMS.includes(room.value)) room.value = DEFAULT_ROOM
  if (!isAmount(roomAmount.value)) roomAmount.value = DEFAULT_AMOUNT
  if (!isTranspose(transpose.value)) transpose.value = 0
  if (!isVoiceColour(voiceColour.value)) voiceColour.value = 0
  if (!isTone(bass.value)) bass.value = 0
  if (!isTone(treble.value)) treble.value = 0

  /* Bumped on every new or cleared take, so a slow restore can't overwrite a
   * newer decision. */
  let changeCount = 0
  let hasRestored = false

  const settings = computed<EffectSettings>(() => ({
    effect: effect.value,
    amount: amount.value,
    room: room.value,
    roomAmount: roomAmount.value,
    isAutotuneOn: isAutotuneOn.value,
    transpose: transpose.value,
    isCartoonOn: isCartoonOn.value,
    voiceColour: voiceColour.value,
    bass: bass.value,
    treble: treble.value,
    trim: trim.value,
  }))

  function setTake(newTake: Take) {
    changeCount++
    take.value = newTake
    trim.value = null
    if (isSaveRecordingsEnabled.value) void saveEffectsTake(newTake)
  }

  function clear() {
    changeCount++
    take.value = null
    trim.value = null
    void deleteSavedEffectsTake()
  }

  /* Once per page load: later visits already have the take in memory. */
  async function restore() {
    if (hasRestored) return

    hasRestored = true

    /* Off: any saved copy is deleted by useSavedRecordingsCleanup */
    if (!isSaveRecordingsEnabled.value) return

    const changeCountAtStart = changeCount
    const saved = await loadEffectsTake()

    if (saved && changeCount === changeCountAtStart) {
      take.value = saved.take
      trim.value = saved.trim
    }
  }

  /* The handles write trim straight through v-model, so it is saved from
   * here. A new take's reset to whole deletes the old take's trim. */
  watch(trim, (window) => {
    if (isSaveRecordingsEnabled.value && take.value) {
      void saveEffectsTrim(take.value, window)
    }
  })

  /* Switching on saves the take already on screen, trim and all. Switching
   * off leaves it in memory; useSavedRecordingsCleanup deletes the saved
   * copy. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled || !take.value) return

    void saveEffectsTake(take.value)
    void saveEffectsTrim(take.value, trim.value)
  })

  return {
    take,
    effect,
    amount,
    room,
    roomAmount,
    isAutotuneOn,
    transpose,
    isCartoonOn,
    voiceColour,
    bass,
    treble,
    trim,
    isNotesMapOpen,
    settings,
    setTake,
    clear,
    restore,
  }
})
