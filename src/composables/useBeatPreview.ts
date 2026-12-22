import { useDocumentVisibility, useRafFn } from '@vueuse/core'

import { playBeatTick, readOutputLatencySeconds } from '@/utils/beatTicks'
import { preferPlaybackAudioSession } from '@/utils/microphoneStream'
import { NO_BEAT } from '@/utils/tempo'

export type BeatPreview = ReturnType<typeof useBeatPreview>

/* Far enough ahead that a slow frame doesn't delay a tick, near enough that a
 * new tempo is heard from the next one */
const LOOKAHEAD_SECONDS = 0.1

/*
 * Ticks at the tempo until stopped, to hear the beat before singing to it.
 *
 * Every start gets a new AudioContext, for the reason in useTakePlayback: after
 * a switch to another app, iOS can leave the old one dead for good.
 */
export function useBeatPreview(bpm: () => number, beatsPerBar: number) {
  const isPlaying = ref(false)
  /* 1 to beatsPerBar as each tick is heard. Null while silent. */
  const beat = ref<number | null>(null)

  let context: AudioContext | null = null
  let volume: ReturnType<typeof createPlaybackVolumeNode> | null = null
  /* The newest tick queued. The next one follows from it and the tempo of the
   * moment, so there is nothing to reschedule when the tempo changes. */
  let lastTick: { number: number; at: number } | null = null
  /* Queued, but not heard yet */
  let comingTicks: { number: number; at: number }[] = []

  function queueTicks(playing: AudioContext, output: AudioNode) {
    const now = playing.currentTime
    const beatSeconds = 60 / bpm()

    while (true) {
      /* Never in the past: a jump to a faster tempo ticks right away, and a
       * stalled page doesn't catch up in a burst */
      const at: number = lastTick
        ? Math.max(now, lastTick.at + beatSeconds)
        : now + LOOKAHEAD_SECONDS
      if (at > now + LOOKAHEAD_SECONDS) return

      const number: number = lastTick ? lastTick.number + 1 : 0
      lastTick = { number, at }
      comingTicks.push(lastTick)
      playBeatTick(playing, output, at, number % beatsPerBar === 0)
    }
  }

  const loop = useRafFn(
    () => {
      if (!context || !volume || bpm() === NO_BEAT) return

      queueTicks(context, volume.input)
      const heardAt = context.currentTime - readOutputLatencySeconds(context)
      while (comingTicks[0] && comingTicks[0].at <= heardAt) {
        beat.value = (comingTicks.shift()!.number % beatsPerBar) + 1
      }
    },
    { immediate: false },
  )

  function stop() {
    loop.pause()
    volume?.stop()
    volume = null
    const closing = context
    context = null
    void closing?.close().catch(() => {})
    lastTick = null
    comingTicks = []
    isPlaying.value = false
    beat.value = null
  }

  /* Call from a tap or key press: a context only starts in one */
  function start() {
    if (isPlaying.value || bpm() === NO_BEAT) return

    isPlaying.value = true
    preferPlaybackAudioSession()
    const newContext = new AudioContext()
    context = newContext
    volume = createPlaybackVolumeNode(newContext)
    const stopIfCurrent = () => {
      if (context === newContext) stop()
    }
    newContext.resume().then(() => {
      if (context !== newContext) return

      /* From here on, a call or a locked phone stops it */
      newContext.addEventListener('statechange', () => {
        if (newContext.state !== 'running') stopIfCurrent()
      })
      loop.resume()
    }, stopIfCurrent)
  }

  watch(bpm, (current) => {
    if (current === NO_BEAT) stop()
  })
  /* Animation frames stop there too, and the ticks with them */
  watch(useDocumentVisibility(), (visibility) => {
    if (visibility === 'hidden') stop()
  })

  onScopeDispose(stop)

  return {
    isPlaying: readonly(isPlaying),
    beat: readonly(beat),
    start,
    stop,
  }
}
