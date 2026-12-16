import { createTakeStorage } from './takeStorage'

/* Named from when Song Analyser was Voice Recorder; renaming it would lose
 * every saved take */
const storage = createTakeStorage('syng-voice-recorder')

export const saveTake = storage.saveTake
export const loadTake = storage.loadTake
export const deleteSavedTake = storage.deleteTake
export const deleteAllSavedTakes = storage.deleteAllTakes
