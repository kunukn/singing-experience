import { deleteSavedPitchTake } from '@/components/pitch-detector/pitchTakePersistence'
import { deleteAllSavedTakes } from '@/components/song-analyser/takePersistence'
import { deleteAllSavedEffectsTakes } from '@/components/voice-effects/effectsTakePersistence'
import { deleteAllSavedLayers } from '@/components/voice-layers/layersPersistence'

/*
 * With Save recordings off, no recording may stay on the device, including
 * one from a program not opened since the page loaded. A program's take store
 * only exists once the program opens, so deleting can't live there: this runs
 * once for the whole app, on start and whenever the switch goes off, here or
 * in another tab.
 */
export function useSavedRecordingsCleanup() {
  const { isSaveRecordingsEnabled } = useSettings()

  watch(
    isSaveRecordingsEnabled,
    (isEnabled) => {
      if (isEnabled) return

      void deleteAllSavedTakes()
      void deleteSavedPitchTake()
      void deleteAllSavedEffectsTakes()
      void deleteAllSavedLayers()
    },
    { immediate: true },
  )
}
