import { useLocalStorage } from '@vueuse/core'

/* Pitch clean-tone gate. Higher = stricter (rejects breath/decay); lower =
 * accepts softer/breathier singing. See usePitchDetection.ts for the full
 * rationale behind the 0.9 default. */
export const DEFAULT_CLARITY_THRESHOLD = 0.9
export const MIN_CLARITY_THRESHOLD = 0.4
export const MAX_CLARITY_THRESHOLD = 1
export const CLARITY_STEP = 0.01

/* "See your voice" idle preview. Shared across every feature and the global
 * SettingsPanel via one localStorage key. */
export const DEFAULT_PREVIEW_ENABLED = false

/* Confetti and fireworks after a win. On by default, except for someone whose
 * device asks for reduced motion; a singer who finds them distracting turns
 * them off once, for every program. */
export const DEFAULT_CELEBRATIONS_ENABLED = !window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches

/* Song Analyser and Pitch Detector keep their last take on the device so it
 * survives a reload. Off keeps it in memory only, for a singer who wants
 * nothing about their voice left behind. Reset to defaults keeps this choice. */
export const DEFAULT_SAVE_RECORDINGS = true

/* The games print how far off pitch a singer is in cents ("G3 +48¢") only
 * when this is on. Off by default: game singers are casual, and the colours,
 * meters and arrows already say sharp or flat. The tools always show cents. */
export const DEFAULT_GAME_CENTS_ENABLED = false

/* The app's own volume, under the device's: a slider position from 0% to
 * 100%. playbackVolume.ts turns it into a level for every sound the app plays.
 * 0% is silence. A silent app could look broken, so the settings button shows
 * the level on every page while it is below 100%. */
export const DEFAULT_PLAYBACK_VOLUME = 1
export const MIN_PLAYBACK_VOLUME = 0
export const MAX_PLAYBACK_VOLUME = 1
export const PLAYBACK_VOLUME_STEP = 0.05

const clarityThreshold = useLocalStorage(
  'syng.clarityThreshold',
  DEFAULT_CLARITY_THRESHOLD,
)

const isPreviewEnabled = useLocalStorage(
  'syng.previewEnabled',
  DEFAULT_PREVIEW_ENABLED,
)

/* writeDefaults off: until the singer flips the switch, nothing is stored, so
 * the default keeps following the device's reduced-motion setting. */
const isCelebrationsEnabled = useLocalStorage(
  'syng.celebrationsEnabled',
  DEFAULT_CELEBRATIONS_ENABLED,
  { writeDefaults: false },
)

const isSaveRecordingsEnabled = useLocalStorage(
  'syng.saveRecordings',
  DEFAULT_SAVE_RECORDINGS,
)

const isGameCentsEnabled = useLocalStorage(
  'syng.gameCentsEnabled',
  DEFAULT_GAME_CENTS_ENABLED,
)

const playbackVolume = useLocalStorage(
  'syng.playbackVolume',
  DEFAULT_PLAYBACK_VOLUME,
)

/* Heal an out-of-range value persisted by an older/edited build. */
if (
  clarityThreshold.value < MIN_CLARITY_THRESHOLD ||
  clarityThreshold.value > MAX_CLARITY_THRESHOLD
) {
  clarityThreshold.value = DEFAULT_CLARITY_THRESHOLD
}

/* Written as "not inside" so an unreadable value (NaN) heals too. */
if (
  !(
    playbackVolume.value >= MIN_PLAYBACK_VOLUME &&
    playbackVolume.value <= MAX_PLAYBACK_VOLUME
  )
) {
  playbackVolume.value = DEFAULT_PLAYBACK_VOLUME
}

export function useSettings() {
  return {
    clarityThreshold,
    isPreviewEnabled,
    isCelebrationsEnabled,
    isSaveRecordingsEnabled,
    isGameCentsEnabled,
    playbackVolume,
  }
}
