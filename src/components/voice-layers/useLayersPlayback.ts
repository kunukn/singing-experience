import { useRafFn } from '@vueuse/core'

import { preferPlaybackAudioSession } from '@/utils/microphoneStream'

import { createLayerVoices, type LayerVoices } from './layerVoices'
import { mixEndMs, type MixTrack } from './mixLayers'

/* Closing the context cuts what still sounds, so it waits for the fade */
const CLOSE_DELAY_MS = 40

/*
 * Plays all tracks together, with one position for the whole timeline. Changes
 * to a track are heard while it plays.
 *
 * Every Play gets a new AudioContext, for the reason in useTakePlayback: after
 * a switch to another app, iOS can leave the old one dead for good.
 */
export function useLayersPlayback(tracks: () => readonly (MixTrack | null)[]) {
  const isPlaying = ref(false)
  const positionMs = ref(0)
  const endMs = computed(() =>
    mixEndMs(tracks().filter((track) => track !== null)),
  )

  let context: AudioContext | null = null
  let volume: ReturnType<typeof createPlaybackVolumeNode> | null = null
  let voices: LayerVoices | null = null
  /* Context time of the timeline's 0:00 */
  let zeroTime = 0

  function readPosition() {
    if (!voices || !context) return positionMs.value

    return Math.max(0, (context.currentTime - zeroTime) * 1000)
  }

  const positionLoop = useRafFn(
    () => {
      const position = readPosition()
      if (position < endMs.value) {
        positionMs.value = position

        return
      }

      closeContext()
      isPlaying.value = false
      positionMs.value = 0
    },
    { immediate: false },
  )

  function closeContext() {
    positionLoop.pause()
    voices?.stop()
    voices = null
    volume?.stop()
    volume = null
    const closing = context
    context = null
    if (closing) {
      setTimeout(() => void closing.close().catch(() => {}), CLOSE_DELAY_MS)
    }
  }

  function soundFrom(startMs: number) {
    if (!context || !volume) return

    voices?.stop()
    voices = createLayerVoices(context, volume.input)
    zeroTime = context.currentTime - startMs / 1000
    voices.start(tracks(), zeroTime)
    positionMs.value = startMs
    positionLoop.resume()
  }

  /* Call from a tap or key press: a context only starts in one */
  function play() {
    closeContext()
    if (positionMs.value >= endMs.value) positionMs.value = 0
    isPlaying.value = true
    preferPlaybackAudioSession()
    const newContext = new AudioContext()
    context = newContext
    volume = createPlaybackVolumeNode(newContext)
    /* A call or a locked phone stops the context: show it as paused */
    newContext.addEventListener('statechange', () => {
      if (context === newContext && newContext.state !== 'running' && voices) {
        pause()
      }
    })
    newContext.resume().then(
      () => {
        if (context === newContext) soundFrom(positionMs.value)
      },
      () => {
        if (context === newContext) pause()
      },
    )
  }

  function pause() {
    positionMs.value = readPosition()
    closeContext()
    isPlaying.value = false
  }

  function seekTo(ms: number) {
    const target = Math.min(endMs.value, Math.max(0, ms))
    if (voices) soundFrom(target)
    else positionMs.value = target
  }

  watch(tracks, (current) => {
    voices?.update(current)
    /* The end can move in front of the playhead */
    if (!isPlaying.value) {
      positionMs.value = Math.min(positionMs.value, endMs.value)
    }
  })

  onScopeDispose(closeContext)

  return {
    isPlaying: readonly(isPlaying),
    positionMs: readonly(positionMs),
    endMs,
    play,
    pause,
    seekTo,
  }
}
