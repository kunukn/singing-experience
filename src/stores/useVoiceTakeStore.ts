import type { TakeAnalysis } from '@/components/song-analyser/analyzeTake'
import {
  deleteSavedTake,
  loadTake,
  saveTake,
} from '@/components/song-analyser/takePersistence'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

/*
 * The Song Analyser's one take. It lives here in memory so it survives
 * navigating around the app, and a copy is saved in the background to survive
 * reloads where the browser allows it and the singer's Save recordings setting
 * is on. Saving is never awaited: memory stays the
 * source of truth, so a storage failure can't reach the singer.
 * Shallow because a Blob and typed arrays have nothing to gain from deep proxies.
 */
export const useVoiceTakeStore = defineStore('voiceTake', () => {
  const take = shallowRef<Take | null>(null)
  const analysis = shallowRef<TakeAnalysis | null>(null)
  const { isSaveRecordingsEnabled } = useSettings()

  /* Bumped on every change, so a slow restore can't overwrite a newer decision. */
  let changeCount = 0
  let hasRestored = false

  function setTake(newTake: Take) {
    changeCount++
    take.value = newTake
    analysis.value = null
    if (isSaveRecordingsEnabled.value) void saveTake(newTake)
  }

  function setAnalysis(newAnalysis: TakeAnalysis) {
    analysis.value = newAnalysis
  }

  function clear() {
    changeCount++
    take.value = null
    analysis.value = null
    void deleteSavedTake()
  }

  /* Once per page load: later visits already have the take in memory. */
  async function restore() {
    if (hasRestored) return

    hasRestored = true

    /* Also catches a copy the switch couldn't delete, or one saved by another
     * tab before the switch went off there. */
    if (!isSaveRecordingsEnabled.value) {
      void deleteSavedTake()

      return
    }

    const changeCountAtStart = changeCount
    const saved = await loadTake()

    if (saved && changeCount === changeCountAtStart) take.value = saved
  }

  /* The switch takes effect at once: off deletes the saved copy, on saves the
   * take already on screen. The take in memory stays either way. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) void deleteSavedTake()
    else if (take.value) void saveTake(take.value)
  })

  return { take, analysis, setTake, setAnalysis, clear, restore }
})
