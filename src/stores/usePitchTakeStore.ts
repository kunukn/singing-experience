import type { PitchTake } from '@/components/pitch-detector/pitchLaneRecorder'
import {
  deleteSavedPitchTake,
  loadPitchTake,
  savePitchTake,
} from '@/components/pitch-detector/pitchTakePersistence'

/*
 * The Pitch Detector's one take. It lives here in memory so it survives
 * navigating around the app, and a copy is saved in the background to survive
 * reloads where the browser allows it and the singer's Save recordings setting
 * is on. Saving is never awaited: memory stays the
 * source of truth, so a storage failure can't reach the singer.
 * Shallow because thousands of samples have nothing to gain from deep proxies,
 * and IndexedDB can't store a proxy anyway.
 */
export const usePitchTakeStore = defineStore('pitchTake', () => {
  const take = shallowRef<PitchTake | null>(null)
  const { isSaveRecordingsEnabled } = useSettings()

  /* Bumped on every change, so a slow restore can't overwrite a newer decision. */
  let changeCount = 0
  let hasRestored = false

  function setTake(newTake: PitchTake) {
    changeCount++
    take.value = newTake
    if (isSaveRecordingsEnabled.value) void savePitchTake(newTake)
  }

  function clear() {
    changeCount++
    take.value = null
    void deleteSavedPitchTake()
  }

  /* Once per page load: later visits already have the take in memory. */
  async function restore() {
    if (hasRestored) return

    hasRestored = true

    /* Also catches a copy the switch couldn't delete, or one saved by another
     * tab before the switch went off there. */
    if (!isSaveRecordingsEnabled.value) {
      void deleteSavedPitchTake()

      return
    }

    const changeCountAtStart = changeCount
    const saved = await loadPitchTake()

    if (saved && changeCount === changeCountAtStart) take.value = saved
  }

  /* The switch takes effect at once: off deletes the saved copy, on saves the
   * take already on screen. The take in memory stays either way. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) void deleteSavedPitchTake()
    else if (take.value) void savePitchTake(take.value)
  })

  return { take, setTake, clear, restore }
})
