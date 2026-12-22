import { useRafFn } from '@vueuse/core'

import { findSoundSpan } from '@/components/song-analyser/trimSilence'
import {
  type LeadIn,
  type RecordedSound,
  type Take,
  useVoiceRecorder,
} from '@/components/song-analyser/useVoiceRecorder'
import {
  MIN_TRIM_MS,
  type TrimWindow,
} from '@/components/voice-effects/voiceEffects'

import { createLayerVoices } from './layerVoices'
import type { MixTrack } from './mixLayers'

const COUNT_IN_SECONDS = 2
/* So the first tick isn't scheduled in the past */
const SCHEDULE_AHEAD_SECONDS = 0.1
const TICK_HZ = 1000
const TICK_SECONDS = 0.05
/* Clear over a voice's quiet start, not startling in headphones */
const TICK_GAIN = 0.25
/* Far past any real device: a wrong report must not eat into the singing */
const MAX_LATENCY_SECONDS = 0.5

/* `latency` is in the spec and in Chrome, but not in TypeScript's types */
type MicSettings = MediaTrackSettings & { latency?: number }

/* Sound out of the speakers plus sound in through the mic. Browsers that leave
 * a part out report 0 for it, and the singer moves the track by hand. */
function readLatencySeconds(context: AudioContext, stream: MediaStream) {
  const settings: MicSettings | undefined = stream
    .getAudioTracks()[0]
    ?.getSettings()
  const latency =
    (context.baseLatency || 0) +
    (context.outputLatency || 0) +
    (settings?.latency || 0)

  return Math.min(MAX_LATENCY_SECONDS, latency)
}

function playTick(context: AudioContext, output: AudioNode, startAt: number) {
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.frequency.value = TICK_HZ
  envelope.gain.setValueAtTime(TICK_GAIN, startAt)
  /* 0.001 is -60 dB; an exponential ramp can't reach 0 */
  envelope.gain.exponentialRampToValueAtTime(0.001, startAt + TICK_SECONDS)
  oscillator.connect(envelope).connect(output)
  oscillator.start(startAt)
  oscillator.stop(startAt + TICK_SECONDS)
}

/* The handles open around the singing. The quiet before it stays in the take:
 * it is what keeps the track in time with the others. */
export function findFirstTrim({
  samples,
  sampleRate,
}: RecordedSound): TrimWindow | null {
  const span = findSoundSpan(samples, sampleRate)
  const isWhole = span?.startSample === 0 && span.endSample >= samples.length
  if (!span || isWhole) return null

  const startMs = Math.round((span.startSample / sampleRate) * 1000)
  const endMs = Math.round((span.endSample / sampleRate) * 1000)

  return endMs - startMs >= MIN_TRIM_MS ? { startMs, endMs } : null
}

type LayerRecordingOptions = {
  tracks: () => readonly (MixTrack | null)[]
  shouldHearTracks: () => boolean
  onTake: (slot: number, take: Take, trim: TrimWindow | null) => void
}

/*
 * Records one track from the start of the timeline, after a count-in, with the
 * switched-on tracks playing along if the singer wants them.
 */
export function useLayerRecording({
  tracks,
  shouldHearTracks,
  onTake,
}: LayerRecordingOptions) {
  /* The slot being recorded, or about to be */
  const slot = ref<number | null>(null)
  /* 2, 1, then null */
  const countIn = ref<number | null>(null)
  const positionMs = ref(0)

  let readSeconds: (() => number) | null = null

  const loop = useRafFn(
    () => {
      const seconds = readSeconds?.() ?? 0
      countIn.value =
        seconds < 0 ? Math.min(COUNT_IN_SECONDS, Math.ceil(-seconds)) : null
      positionMs.value = Math.max(0, seconds * 1000)
    },
    { immediate: false },
  )

  function createLeadIn(context: AudioContext, stream: MediaStream): LeadIn {
    const startsAt =
      context.currentTime + SCHEDULE_AHEAD_SECONDS + COUNT_IN_SECONDS
    const volume = createPlaybackVolumeNode(context)
    for (let second = COUNT_IN_SECONDS; second > 0; second--) {
      playTick(context, volume.input, startsAt - second)
    }
    const voices = createLayerVoices(context, volume.input)
    if (shouldHearTracks()) voices.start(tracks(), startsAt)

    readSeconds = () => context.currentTime - startsAt
    countIn.value = COUNT_IN_SECONDS
    loop.resume()

    return {
      startsAt,
      readLatencySeconds: () => readLatencySeconds(context, stream),
      stop: () => {
        voices.stop()
        volume.stop()
      },
    }
  }

  const recorder = useVoiceRecorder({
    createLeadIn,
    shouldKeepSilence: true,
    onTake: (take, sound) => {
      if (slot.value !== null) onTake(slot.value, take, findFirstTrim(sound))
    },
  })

  watch(recorder.status, (status) => {
    if (status !== 'idle') return

    loop.pause()
    readSeconds = null
    slot.value = null
    countIn.value = null
    positionMs.value = 0
  })

  /* Call from a tap: iOS only starts sound in one */
  async function start(newSlot: number) {
    if (recorder.status.value !== 'idle') return

    slot.value = newSlot
    await recorder.start()
    /* Refused before it left 'idle', which the watch above can't see */
    if (recorder.status.value === 'idle') slot.value = null
  }

  /* During the count-in there is nothing to keep, so it only ends it */
  function stop() {
    recorder.stop()
  }

  return {
    status: recorder.status,
    elapsedMs: recorder.elapsedMs,
    errorKey: recorder.errorKey,
    liveStream: recorder.liveStream,
    slot: readonly(slot),
    countIn: readonly(countIn),
    positionMs: readonly(positionMs),
    start,
    stop,
  }
}
