import { useLocalStorage } from '@vueuse/core'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  deleteSavedEffectsTake,
  loadEffectsTake,
  MAX_TAKES,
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

function isSpot(value: number) {
  return Number.isInteger(value) && value >= 0 && value < MAX_TAKES
}

/*
 * Voice Effects' takes and the effect on them. There is a spot for each of
 * MAX_TAKES takes and one rule: a new take goes into the picked spot, over
 * what was there. The first spot is picked until the singer picks another, so
 * only one take is kept unless they ask for more.
 *
 * The takes and their trims live in memory, so they survive moving around the
 * app, and a copy is saved in the background to survive reloads where the
 * browser allows it and the singer's Save recordings setting is on, as in
 * useVoiceTakeStore. Saving is never awaited: memory stays the source of
 * truth.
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
  /* Replaced whole on every change, never written into */
  const spots = shallowRef<readonly (SavedEffectsTake | null)[]>(
    Array.from({ length: MAX_TAKES }, () => null),
  )
  /* Not shared live between tabs: a pick in one would send a recording
   * running in the other to the wrong spot. */
  const selectedSpot = useLocalStorage('syng.voiceEffectsSpot', 0, {
    listenToStorageChanges: false,
  })
  /* What the newest take was recorded over, for Keep both. In memory only. */
  const replaced = shallowRef<{
    spot: number
    saved: SavedEffectsTake
  } | null>(null)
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
  if (!isSpot(selectedSpot.value)) selectedSpot.value = 0

  /* Spots given a new take or cleared since the page loaded, so a slow
   * restore can't overwrite a newer decision. */
  const changedSpots = new Set<number>()
  let hasRestored = false

  const take = computed(() => spots.value[selectedSpot.value]?.take ?? null)
  /* Belongs to one take: a new take starts whole. The handles write it
   * straight through v-model, so it is saved from here. */
  const trim = computed<TrimWindow | null>({
    get: () => spots.value[selectedSpot.value]?.trim ?? null,
    set: (window) => {
      const spot = selectedSpot.value
      const current = spots.value[spot]
      if (!current) return

      writeSpot(spot, { take: current.take, trim: window })
      if (isSaveRecordingsEnabled.value) {
        void saveEffectsTrim(spot, current.take, window)
      }
    },
  })
  const filledSpots = computed(() => spots.value.map((saved) => saved !== null))
  /* Offered where it happened, while there is a spot to move the new take to */
  const canKeepBoth = computed(
    () =>
      replaced.value?.spot === selectedSpot.value &&
      filledSpots.value.includes(false),
  )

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

  function writeSpot(spot: number, saved: SavedEffectsTake | null) {
    spots.value = spots.value.with(spot, saved)
  }

  function fillSpot(spot: number, saved: SavedEffectsTake) {
    changedSpots.add(spot)
    writeSpot(spot, saved)
    if (!isSaveRecordingsEnabled.value) return

    void saveEffectsTake(spot, saved.take)
    void saveEffectsTrim(spot, saved.take, saved.trim)
  }

  function setTake(newTake: Take, spot = selectedSpot.value) {
    const previous = spots.value[spot]
    replaced.value = previous ? { spot, saved: previous } : null
    fillSpot(spot, { take: newTake, trim: null })
  }

  /* As if the singer had picked an empty spot before recording: the old take
   * is back where it was, and the new one, still picked, is in a spot of its
   * own. */
  function keepBoth() {
    if (!canKeepBoth.value || !replaced.value) return

    const { spot, saved: oldTake } = replaced.value
    const newTake = spots.value[spot]
    if (!newTake) return

    const freeSpot = filledSpots.value.indexOf(false)
    replaced.value = null
    fillSpot(freeSpot, newTake)
    selectedSpot.value = freeSpot
    fillSpot(spot, oldTake)
  }

  /* The cleared spot stays picked, so the next take goes there. With nothing
   * left, it starts over from the first. */
  function clear() {
    const spot = selectedSpot.value
    changedSpots.add(spot)
    writeSpot(spot, null)
    if (replaced.value?.spot === spot) replaced.value = null
    if (!filledSpots.value.includes(true)) selectedSpot.value = 0
    void deleteSavedEffectsTake(spot)
  }

  async function restoreSpot(spot: number) {
    const saved = await loadEffectsTake(spot)
    if (saved && !changedSpots.has(spot)) writeSpot(spot, saved)
  }

  /* Once per page load: later visits already have the takes in memory. */
  async function restore() {
    if (hasRestored) return

    hasRestored = true

    /* Off: any saved copy is deleted by useSavedRecordingsCleanup */
    if (!isSaveRecordingsEnabled.value) return

    /* The picked take first: it is the one on screen */
    const pickedSpot = selectedSpot.value
    await restoreSpot(pickedSpot)
    for (const spot of spots.value.keys()) {
      if (spot !== pickedSpot) await restoreSpot(spot)
    }

    /* Nothing in the picked spot: show a take that is there, unless the
     * singer has done something in the meantime */
    const firstFilled = filledSpots.value.indexOf(true)
    if (
      firstFilled !== -1 &&
      take.value === null &&
      changedSpots.size === 0 &&
      selectedSpot.value === pickedSpot
    ) {
      selectedSpot.value = firstFilled
    }
  }

  /* Switching on saves the takes already in memory, trims and all. Switching
   * off leaves them there; useSavedRecordingsCleanup deletes the saved
   * copies. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) return

    for (const [spot, saved] of spots.value.entries()) {
      if (!saved) continue

      void saveEffectsTake(spot, saved.take)
      void saveEffectsTrim(spot, saved.take, saved.trim)
    }
  })

  return {
    take,
    filledSpots,
    selectedSpot,
    canKeepBoth,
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
    keepBoth,
    clear,
    restore,
  }
})
