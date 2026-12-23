import { useLocalStorage } from '@vueuse/core'

import type { TakeAnalysis } from '@/components/song-analyser/analyzeTake'
import {
  deleteSavedTake,
  loadTake,
  saveTake,
} from '@/components/song-analyser/takePersistence'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

type AnalysedTake = {
  take: Take
  /* null until the singer asks for it. In memory only: a saved one would go
   * stale whenever the scoring changes. */
  analysis: TakeAnalysis | null
}

/* The Song Analyser's takes, each with its analysis (see useTakeSpots). */
export const useVoiceTakeStore = defineStore('voiceTake', () => {
  const selectedSpot = useLocalStorage('syng.songAnalyserSpot', 0, {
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
  } = useTakeSpots<AnalysedTake>({
    selectedSpot,
    fromNewTake: (newTake) => ({ take: newTake, analysis: null }),
    save: (spot, { take: savedTake }) => void saveTake(spot, savedTake),
    load: async (spot) => {
      const savedTake = await loadTake(spot)

      return savedTake && { take: savedTake, analysis: null }
    },
    remove: (spot) => void deleteSavedTake(spot),
  })

  const analysis = computed(() => selected.value?.analysis ?? null)
  /* How each take did, for the picker; null until it is analysed, or when it
   * has too little singing to rate */
  const spotLevels = computed(() =>
    spots.value.map((content) => content?.analysis?.rating?.level ?? null),
  )

  /* Switching takes stops a running analysis, so one that finishes is always
   * the picked take's. */
  function setAnalysis(newAnalysis: TakeAnalysis) {
    updateSelected({ analysis: newAnalysis })
  }

  /* A take from another program, into an empty spot */
  function addCopy(newTake: Take) {
    return addToFreeSpot({ take: newTake, analysis: null })
  }

  return {
    spots,
    take,
    analysis,
    filledSpots,
    spotLevels,
    selectedSpot,
    canKeepBoth,
    freeSpot,
    setTake,
    addCopy,
    setAnalysis,
    keepBoth,
    clear,
    restore,
  }
})
