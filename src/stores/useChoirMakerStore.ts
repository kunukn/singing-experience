import { useDebounceFn, useLocalStorage } from '@vueuse/core'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  AMOUNT_MAX,
  AMOUNT_MIN,
  AMOUNT_STEP,
  type Room,
  ROOMS,
  SPEED_AS_SUNG,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_STEP,
} from '@/components/voice-effects/voiceEffects'
import { DEFAULT_MIX_ROOM } from '@/components/choir-maker/mixRoom'
import { isAllowedBpm, NO_BEAT } from '@/components/choir-maker/beat'
import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
  type TrackSettings,
  MAX_TRACKS,
} from '@/components/choir-maker/tracks'
import {
  deleteSavedTrack,
  loadTrack,
  saveTrackSettings,
  saveTrackTake,
} from '@/components/choir-maker/tracksPersistence'

/* A dragged volume slider changes many times a second */
const SAVE_SETTINGS_DELAY_MS = 300
/* Storage can hang, and the singer can't record until it is given up on. Long
 * enough that slow storage isn't mistaken for that. */
const RESTORE_LIMIT_MS = 5000

const isAllowedAmount = (amount: number) =>
  amount >= AMOUNT_MIN && amount <= AMOUNT_MAX && amount % AMOUNT_STEP === 0
const isAllowedSpeed = (speed: number) =>
  speed >= SPEED_MIN && speed <= SPEED_MAX && speed % SPEED_STEP === 0

/*
 * Choir Maker's tracks. They live in memory, so they survive moving around the
 * app, and are saved in the background to survive a reload while Save
 * recordings is on. As in useTakeSpots, saving is never awaited: a storage
 * failure can't reach the singer. Not useTakeSpots itself, which is about
 * picking one take of several; here all of them play.
 */
export const useChoirMakerStore = defineStore('choirMaker', () => {
  const { isSaveRecordingsEnabled } = useSettings()

  /* Whether the other tracks play while a new one is recorded */
  const shouldHearTracks = useLocalStorage('syng.choirMakerHearTracks', true)
  /* One tempo for all tracks. NO_BEAT for none. Not shared between open tabs:
   * a pick in one would change the beat under tracks recorded in another. */
  const bpm = useLocalStorage('syng.choirMakerBpm', NO_BEAT, {
    listenToStorageChanges: false,
  })
  if (!isAllowedBpm(bpm.value)) bpm.value = NO_BEAT
  /* Off until asked for: without headphones the mic records the ticks. The
   * count-in and the dots give the beat either way. */
  const shouldHearBeat = useLocalStorage('syng.choirMakerBeatSound', false)
  const isChartOpen = useLocalStorage('syng.choirMakerChart', false)
  /* The room all tracks are heard in, and how much of it */
  const room = useLocalStorage<Room>(
    'syng.choirMakerRoom',
    DEFAULT_MIX_ROOM.room,
  )
  if (!ROOMS.includes(room.value)) room.value = DEFAULT_MIX_ROOM.room
  const roomAmount = useLocalStorage(
    'syng.choirMakerRoomAmount',
    DEFAULT_MIX_ROOM.roomAmount,
  )
  if (!isAllowedAmount(roomAmount.value)) {
    roomAmount.value = DEFAULT_MIX_ROOM.roomAmount
  }
  /* How fast all tracks play, in percent of the speed sung */
  const speed = useLocalStorage('syng.choirMakerSpeed', SPEED_AS_SUNG)
  if (!isAllowedSpeed(speed.value)) speed.value = SPEED_AS_SUNG

  /* Shallow: a Blob has nothing to gain from a deep proxy. Replaced whole on
   * every change. */
  const tracks = shallowRef<readonly (Track | null)[]>(
    Array.from({ length: MAX_TRACKS }, () => null),
  )

  /* Slots recorded, copied to or cleared since the page loaded, so a slow restore can't
   * overwrite a newer decision. */
  const changedSlots = new Set<number>()
  let hasRestored = false
  /* Saved tracks are still coming in. Recording waits: one could turn up in the
   * very slot being recorded. */
  const isRestoring = ref(false)

  function saveAllSettings() {
    if (!isSaveRecordingsEnabled.value) return

    for (const [slot, track] of tracks.value.entries()) {
      if (track) void saveTrackSettings(slot, track)
    }
  }

  const saveSettingsSoon = useDebounceFn(
    saveAllSettings,
    SAVE_SETTINGS_DELAY_MS,
  )

  function setTrack(slot: number, track: Track) {
    changedSlots.add(slot)
    tracks.value = tracks.value.with(slot, track)
    if (!isSaveRecordingsEnabled.value) return

    void saveTrackTake(slot, track.take)
    void saveTrackSettings(slot, track)
  }

  function setTake(slot: number, take: Take, trim: Track['trim']) {
    setTrack(slot, { ...DEFAULT_TRACK_SETTINGS, take, trim, bpm: bpm.value })
  }

  /* As if the track had been recorded again, settings and all. Only into an
   * empty slot, and not while a saved track could still turn up in it. */
  function copyTrack(from: number, to: number) {
    const track = tracks.value[from]
    if (!track || tracks.value[to] !== null || isRestoring.value) return

    setTrack(to, { ...track })
  }

  /* A take from another program. Under the same rule as copyTrack: false when
   * the slot isn't free. The part kept starts at 0:00: unlike in a track
   * recorded here, what was cut before it says nothing about the timing. */
  function addCopy(slot: number, take: Take, trim: Track['trim']): boolean {
    if (tracks.value[slot] !== null || isRestoring.value) return false

    setTrack(slot, {
      ...DEFAULT_TRACK_SETTINGS,
      take,
      trim,
      offsetMs: 0 - (trim?.startMs ?? 0),
      bpm: bpm.value,
    })

    return true
  }

  function updateTrack(slot: number, changes: Partial<TrackSettings>) {
    const track = tracks.value[slot]
    if (!track) return

    tracks.value = tracks.value.with(slot, { ...track, ...changes })
    void saveSettingsSoon()
  }

  function removeTrack(slot: number) {
    changedSlots.add(slot)
    tracks.value = tracks.value.with(slot, null)
    void deleteSavedTrack(slot)
  }

  /* Once per page load: later visits already have the tracks in memory. */
  async function restore() {
    if (hasRestored) return

    hasRestored = true
    /* Off: any saved copy is deleted by useSavedRecordingsCleanup */
    if (!isSaveRecordingsEnabled.value) return

    isRestoring.value = true
    const giveUpTimer = setTimeout(() => {
      isRestoring.value = false
    }, RESTORE_LIMIT_MS)

    for (let slot = 0; slot < MAX_TRACKS; slot++) {
      const track = await loadTrack(slot)
      if (!isRestoring.value) return
      if (!track || changedSlots.has(slot)) continue

      tracks.value = tracks.value.with(slot, track)
      /* Another tab may have picked a different one since */
      if (track.bpm !== undefined) bpm.value = track.bpm
    }

    clearTimeout(giveUpTimer)
    isRestoring.value = false
  }

  /* Switching on saves the tracks already in memory. Switching off is handled
   * for every program by useSavedRecordingsCleanup. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) return

    for (const [slot, track] of tracks.value.entries()) {
      if (track) void saveTrackTake(slot, track.take)
    }
    saveAllSettings()
  })

  return {
    tracks,
    isRestoring: readonly(isRestoring),
    shouldHearTracks,
    bpm,
    shouldHearBeat,
    isChartOpen,
    room,
    roomAmount,
    speed,
    setTake,
    copyTrack,
    addCopy,
    updateTrack,
    removeTrack,
    restore,
  }
})
