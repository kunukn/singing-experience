import { useLocalStorage } from '@vueuse/core'

/*
 * The voice-type ribbon drawn beside a chart's note axis. Off by default so a
 * first visit shows an uncluttered chart; the singer opts in from the
 * settings toggle. One key across every chart, so turning it on once carries
 * over — the same deal the shared voice range gets.
 */
const isVoiceTypeRibbonVisible = useLocalStorage('syng.voiceTypeRibbon', false)

export function useVoiceTypeRibbon() {
  return { isVoiceTypeRibbonVisible }
}
