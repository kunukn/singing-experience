import { watchDebounced } from '@vueuse/core'

import {
  peakLimitGain,
  renderRoom,
} from '@/components/voice-effects/renderEffect'

import { mixDown, MIX_SAMPLE_RATE, type MixTrack } from './mixDown'
import type { MixRoomSettings } from './mixRoom'

/* A dragged track or volume changes many times a second */
const MEASURE_DELAY_MS = 200

/*
 * What to turn the tracks down by because of their room, on top of mixGain:
 * its echoes add to the loudest moments, which would crackle. Found by
 * rendering the whole mix in the room, just as the download does, so both are
 * equally loud. Until a change is measured, the gain before it holds.
 */
export function useRoomGain(
  tracks: () => readonly (MixTrack | null)[],
  settings: () => MixRoomSettings,
) {
  const gain = ref(1)
  let requestCount = 0

  async function measure() {
    const requestId = ++requestCount
    const { room, roomAmount } = settings()
    if (room === 'none') {
      gain.value = 1

      return
    }

    const samples = mixDown(tracks().filter((track) => track !== null))
    if (samples.length === 0) return

    try {
      const rendered = await renderRoom(
        { samples, sampleRate: MIX_SAMPLE_RATE },
        room,
        roomAmount,
      )
      if (requestId === requestCount) gain.value = peakLimitGain(rendered)
    } catch {
      /* Too loud at worst: the tracks still play */
    }
  }

  watchDebounced(
    [tracks, () => settings().room, () => settings().roomAmount],
    () => void measure(),
    { debounce: MEASURE_DELAY_MS, immediate: true },
  )

  return readonly(gain)
}
