import { useLocalStorage } from '@vueuse/core'

import {
  deleteSavedEffectsTake,
  loadEffectsTake,
  saveEffectsTake,
  saveEffectsTrim,
  type SavedEffectsTake,
} from '@/components/voice-effects/effectsTakePersistence'
import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  DEFAULT_AMOUNT,
  type EffectSettings,
  FINE_TUNE_MAX,
  FINE_TUNE_MIN,
  type Room,
  ROOMS,
  SPEED_AS_SUNG,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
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

/* A first take plays as sung: the singer picks what to add */
const DEFAULT_EFFECT: VoiceEffect = 'original'
const DEFAULT_ROOM: Room = 'none'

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

function isFineTune(value: number) {
  return (
    Number.isInteger(value) && value >= FINE_TUNE_MIN && value <= FINE_TUNE_MAX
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

function isSpeed(value: number) {
  return (
    Number.isInteger(value) &&
    value >= SPEED_MIN &&
    value <= SPEED_MAX &&
    value % SPEED_STEP === 0
  )
}

/*
 * Voice Effects' takes, each with its trim (see useTakeSpots), and the effect
 * on them.
 *
 * The effect, its amount, the room and its amount, autotune, the key with its Fine tune and Cartoon voice, Voice,
 * bass and treble, speed, and "See your notes" are the singer's
 * choices, kept across takes, so they are stored as settings instead: a
 * reload keeps them whatever Save recordings says, and "Reset to defaults"
 * clears them.
 */
export const useVoiceEffectsStore = defineStore('voiceEffects', () => {
  const selectedSpot = useLocalStorage('syng.voiceEffectsSpot', 0, {
    listenToStorageChanges: false,
  })
  const {
    spots,
    selected,
    take,
    filledSpots,
    canKeepBoth,
    freeSpot,
    updateSelected,
    setTake,
    addToFreeSpot,
    keepBoth,
    clear,
    restore,
  } = useTakeSpots<SavedEffectsTake>({
    selectedSpot,
    fromNewTake: (newTake) => ({ take: newTake, trim: null }),
    save: (spot, saved) => {
      void saveEffectsTake(spot, saved.take)
      void saveEffectsTrim(spot, saved.take, saved.trim)
    },
    load: loadEffectsTake,
    remove: (spot) => void deleteSavedEffectsTake(spot),
  })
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
  const fineTune = useLocalStorage('syng.voiceEffectsFineTune', 0)
  const isCartoonOn = useLocalStorage('syng.voiceEffectsCartoon', false)
  const voiceColour = useLocalStorage('syng.voiceEffectsVoiceColour', 0)
  const bass = useLocalStorage('syng.voiceEffectsBass', 0)
  const treble = useLocalStorage('syng.voiceEffectsTreble', 0)
  const speed = useLocalStorage('syng.voiceEffectsSpeed', SPEED_AS_SUNG)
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
  if (!isFineTune(fineTune.value)) fineTune.value = 0
  if (!isVoiceColour(voiceColour.value)) voiceColour.value = 0
  if (!isTone(bass.value)) bass.value = 0
  if (!isTone(treble.value)) treble.value = 0
  if (!isSpeed(speed.value)) speed.value = SPEED_AS_SUNG

  /* Belongs to one take: a new take starts whole. The handles write it
   * straight through v-model, so it is saved from here. */
  const trim = computed<TrimWindow | null>({
    get: () => selected.value?.trim ?? null,
    set: (window) => {
      if (!take.value) return

      updateSelected({ trim: window })
      if (isSaveRecordingsEnabled.value) {
        void saveEffectsTrim(selectedSpot.value, take.value, window)
      }
    },
  })

  const settings = computed<EffectSettings>(() => ({
    effect: effect.value,
    amount: amount.value,
    room: room.value,
    roomAmount: roomAmount.value,
    isAutotuneOn: isAutotuneOn.value,
    transpose: transpose.value,
    fineTune: fineTune.value,
    isCartoonOn: isCartoonOn.value,
    voiceColour: voiceColour.value,
    bass: bass.value,
    treble: treble.value,
    speed: speed.value,
    trim: trim.value,
  }))

  return {
    spots,
    take,
    filledSpots,
    selectedSpot,
    canKeepBoth,
    freeSpot,
    effect,
    amount,
    room,
    roomAmount,
    isAutotuneOn,
    transpose,
    fineTune,
    isCartoonOn,
    voiceColour,
    bass,
    treble,
    speed,
    trim,
    isNotesMapOpen,
    settings,
    setTake,
    addCopy: addToFreeSpot,
    keepBoth,
    clear,
    restore,
  }
})
