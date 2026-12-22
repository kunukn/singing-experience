import { useDebounceFn, useLocalStorage } from '@vueuse/core'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import { isAllowedBpm, NO_BEAT } from '@/components/voice-layers/beat'
import {
  DEFAULT_LAYER_SETTINGS,
  type Layer,
  type LayerSettings,
  MAX_LAYERS,
} from '@/components/voice-layers/layers'
import {
  deleteSavedLayer,
  loadLayer,
  saveLayerSettings,
  saveLayerTake,
} from '@/components/voice-layers/layersPersistence'

/* A dragged volume slider changes many times a second */
const SAVE_SETTINGS_DELAY_MS = 300
/* Storage can hang, and the singer can't record until it is given up on. Long
 * enough that slow storage isn't mistaken for that. */
const RESTORE_LIMIT_MS = 5000

/*
 * Voice Layers' tracks. They live in memory, so they survive moving around the
 * app, and are saved in the background to survive a reload while Save
 * recordings is on. As in useTakeSpots, saving is never awaited: a storage
 * failure can't reach the singer. Not useTakeSpots itself, which is about
 * picking one take of several; here all of them play.
 */
export const useVoiceLayersStore = defineStore('voiceLayers', () => {
  const { isSaveRecordingsEnabled } = useSettings()

  /* Whether the other tracks play while a new one is recorded */
  const shouldHearTracks = useLocalStorage('syng.voiceLayersHearTracks', true)
  /* One tempo for all tracks. NO_BEAT for none. Not shared between open tabs:
   * a pick in one would change the beat under tracks recorded in another. */
  const bpm = useLocalStorage('syng.voiceLayersBpm', NO_BEAT, {
    listenToStorageChanges: false,
  })
  if (!isAllowedBpm(bpm.value)) bpm.value = NO_BEAT
  /* Off until asked for: without headphones the mic records the ticks. The
   * count-in and the dots give the beat either way. */
  const shouldHearBeat = useLocalStorage('syng.voiceLayersBeatSound', false)

  /* Shallow: a Blob has nothing to gain from a deep proxy. Replaced whole on
   * every change. */
  const layers = shallowRef<readonly (Layer | null)[]>(
    Array.from({ length: MAX_LAYERS }, () => null),
  )

  /* Slots recorded or cleared since the page loaded, so a slow restore can't
   * overwrite a newer decision. */
  const changedSlots = new Set<number>()
  let hasRestored = false
  /* Saved tracks are still coming in. Recording waits: one could turn up in the
   * very slot being recorded. */
  const isRestoring = ref(false)

  function saveAllSettings() {
    if (!isSaveRecordingsEnabled.value) return

    for (const [slot, layer] of layers.value.entries()) {
      if (layer) void saveLayerSettings(slot, layer)
    }
  }

  const saveSettingsSoon = useDebounceFn(
    saveAllSettings,
    SAVE_SETTINGS_DELAY_MS,
  )

  function setTake(slot: number, take: Take, trim: Layer['trim']) {
    const layer: Layer = {
      ...DEFAULT_LAYER_SETTINGS,
      take,
      trim,
      bpm: bpm.value,
    }
    changedSlots.add(slot)
    layers.value = layers.value.with(slot, layer)
    if (!isSaveRecordingsEnabled.value) return

    void saveLayerTake(slot, take)
    void saveLayerSettings(slot, layer)
  }

  function updateLayer(slot: number, changes: Partial<LayerSettings>) {
    const layer = layers.value[slot]
    if (!layer) return

    layers.value = layers.value.with(slot, { ...layer, ...changes })
    void saveSettingsSoon()
  }

  function removeLayer(slot: number) {
    changedSlots.add(slot)
    layers.value = layers.value.with(slot, null)
    void deleteSavedLayer(slot)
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

    for (let slot = 0; slot < MAX_LAYERS; slot++) {
      const layer = await loadLayer(slot)
      if (!isRestoring.value) return
      if (!layer || changedSlots.has(slot)) continue

      layers.value = layers.value.with(slot, layer)
      /* Another tab may have picked a different one since */
      if (layer.bpm !== undefined) bpm.value = layer.bpm
    }

    clearTimeout(giveUpTimer)
    isRestoring.value = false
  }

  /* Switching on saves the tracks already in memory. Switching off is handled
   * for every program by useSavedRecordingsCleanup. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) return

    for (const [slot, layer] of layers.value.entries()) {
      if (layer) void saveLayerTake(slot, layer.take)
    }
    saveAllSettings()
  })

  return {
    layers,
    isRestoring: readonly(isRestoring),
    shouldHearTracks,
    bpm,
    shouldHearBeat,
    setTake,
    updateLayer,
    removeLayer,
    restore,
  }
})
