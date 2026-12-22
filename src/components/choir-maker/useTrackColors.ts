import { voiceTypeColor } from '@/utils/pitchColors'

/* Stops of the voice palette, ordered so neighbouring tracks look different.
 * Not its red, which means recording here: the last track is pink instead. */
const TRACK_COLOR_INDEXES = [5, 1, 3, 2, 4]

/* Each slot's colour, the same in its lane and in the harmony chart */
export function useTrackColors() {
  const { isDark } = useDarkMode()

  return computed(() => [
    ...TRACK_COLOR_INDEXES.map((index) => voiceTypeColor(index, isDark.value)),
    isDark.value ? 'var(--p-pink-400)' : 'var(--p-pink-600)',
  ])
}
