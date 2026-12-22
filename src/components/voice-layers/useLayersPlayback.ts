import { useRafFn } from '@vueuse/core'

import { preferPlaybackAudioSession } from '@/utils/microphoneStream'

import { keptSpan } from './layerTiming'
import { createLayerVoices, type LayerVoices } from './layerVoices'
import { mixEndMs, type MixTrack } from './mixLayers'

/* Closing the context cuts what still sounds, so it waits for the fade */
const CLOSE_DELAY_MS = 40

/*
 * Plays all tracks together, or one alone, with one position for the whole
 * timeline. Changes to a track are heard while it plays.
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
  /* The track playing alone. Forgotten as soon as it stops, so it never
   * lingers as a second on/off setting. */
  const soloSlot = ref<number | null>(null)
  /* One playing alone sounds even when it is switched off */
  const heardTracks = computed(() =>
    soloSlot.value === null
      ? tracks()
      : tracks().map(
          (track, slot) => track && { ...track, isOn: slot === soloSlot.value },
        ),
  )

  function spanOf(slot: number) {
    const track = tracks()[slot]

    return track ? keptSpan(track, track.buffer.duration * 1000) : null
  }

  /* Where the playing stops by itself */
  const stopMs = computed(() =>
    soloSlot.value === null
      ? endMs.value
      : (spanOf(soloSlot.value)?.endMs ?? endMs.value),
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
      if (position < stopMs.value) {
        positionMs.value = position

        return
      }

      closeContext()
      isPlaying.value = false
      soloSlot.value = null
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
    voices.start(heardTracks.value, zeroTime)
    positionMs.value = startMs
    positionLoop.resume()
  }

  function startPlaying() {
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

  /* Call both from a tap or key press: a context only starts in one. While
   * something plays they only change what is heard, and the sound runs on. */
  function play() {
    soloSlot.value = null
    if (!isPlaying.value) startPlaying()
  }

  /* From the playhead, or from the track's own start if it is silent there */
  function playOnly(slot: number) {
    const span = spanOf(slot)
    if (!span) return

    soloSlot.value = slot
    const position = readPosition()
    if (position < span.startMs || position >= span.endMs) seekTo(span.startMs)
    if (!isPlaying.value) startPlaying()
  }

  function pause() {
    positionMs.value = readPosition()
    closeContext()
    isPlaying.value = false
    soloSlot.value = null
  }

  function seekTo(ms: number) {
    const target = Math.min(endMs.value, Math.max(0, ms))
    if (voices) soundFrom(target)
    else positionMs.value = target
  }

  watch(heardTracks, (current) => {
    const isSoloGone = soloSlot.value !== null && !current[soloSlot.value]
    if (isSoloGone) pause()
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
    soloSlot: readonly(soloSlot),
    play,
    playOnly,
    pause,
    seekTo,
  }
}
