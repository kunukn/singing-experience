import { useLocalStorage } from '@vueuse/core'

/* Whether recording shows the notes being sung, in every program that records.
 * Keeps its Voice Recorder name so saved settings survive the rename. */
const showLiveNotes = useLocalStorage('syng.voiceRecorderLiveNotes', true)

export function useShowLiveNotes() {
  return showLiveNotes
}
