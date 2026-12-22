import { useRafFn } from '@vueuse/core'

import { findSoundSpan } from '@/components/song-analyser/trimSilence'
import {
  type LeadIn,
  MAX_RECORDING_MS,
  type RecordedSound,
  type Take,
  useVoiceRecorder,
} from '@/components/song-analyser/useVoiceRecorder'
import {
  MIN_TRIM_MS,
  type TrimWindow,
} from '@/components/voice-effects/voiceEffects'
import {
  MAX_LATENCY_SECONDS,
  playBeatTick,
  playPlainTick,
  readOutputLatencySeconds,
} from '@/utils/beatTicks'

import { BEATS_PER_BAR, beatInBar, NO_BEAT } from './beat'
import { createTrackVoices } from './trackVoices'
import type { MixTrack } from './mixDown'

/* 3, 2, 1. Not a whole bar: a fourth beat is only more waiting. */
const COUNT_IN_TICKS = 3
/* Without a tempo: two seconds in all, enough to breathe in */
const PLAIN_TICK_SECONDS = 2 / COUNT_IN_TICKS
/* So the first tick isn't scheduled in the past */
const SCHEDULE_AHEAD_SECONDS = 0.1

/* `latency` is in the spec and in Chrome, but not in TypeScript's types */
type MicSettings = MediaTrackSettings & { latency?: number }

/* Sound out of the speakers plus sound in through the mic. Browsers that leave
 * a part out report 0 for it, and the singer moves the track by hand. */
function readLatencySeconds(context: AudioContext, stream: MediaStream) {
  const settings: MicSettings | undefined = stream
    .getAudioTracks()[0]
    ?.getSettings()

  return Math.min(
    MAX_LATENCY_SECONDS,
    readOutputLatencySeconds(context) + (settings?.latency || 0),
  )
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

type TrackRecordingOptions = {
  tracks: () => readonly (MixTrack | null)[]
  shouldHearTracks: () => boolean
  /* NO_BEAT for none */
  bpm: () => number
  /* Whether the beat ticks on through the take. The count-in always does. */
  shouldHearBeat: () => boolean
  onTake: (slot: number, take: Take, trim: TrimWindow | null) => void
}

/*
 * Records one track from the start of the timeline, after a count-in, with the
 * switched-on tracks and the beat playing along if the singer wants them.
 */
export function useTrackRecording({
  tracks,
  shouldHearTracks,
  bpm,
  shouldHearBeat,
  onTake,
}: TrackRecordingOptions) {
  /* The slot being recorded, or about to be */
  const slot = ref<number | null>(null)
  /* 3 to 1, then null */
  const countIn = ref<number | null>(null)
  /* 1–4 from the count-in on, which starts on 2 so the take starts on 1. Null
   * without a tempo. */
  const beat = ref<number | null>(null)
  const positionMs = ref(0)

  /* Where the singer is on the timeline, by ear. Below 0 in the count-in. */
  let readSeconds: (() => number) | null = null
  let takeBpm = NO_BEAT
  let tickSeconds = PLAIN_TICK_SECONDS

  const loop = useRafFn(
    () => {
      const seconds = readSeconds?.() ?? 0
      countIn.value =
        seconds < 0
          ? Math.min(COUNT_IN_TICKS, Math.ceil(-seconds / tickSeconds))
          : null
      const hasBeat =
        takeBpm !== NO_BEAT && seconds >= -COUNT_IN_TICKS * tickSeconds
      beat.value = hasBeat ? beatInBar(seconds, takeBpm) : null
      positionMs.value = Math.max(0, seconds * 1000)
    },
    { immediate: false },
  )

  function createLeadIn(context: AudioContext, stream: MediaStream): LeadIn {
    takeBpm = bpm()
    tickSeconds = takeBpm === NO_BEAT ? PLAIN_TICK_SECONDS : 60 / takeBpm
    const startsAt =
      context.currentTime +
      SCHEDULE_AHEAD_SECONDS +
      COUNT_IN_TICKS * tickSeconds
    const volume = createPlaybackVolumeNode(context)
    /* All at once: the longest take has 200 beats at most, and stopping fades
     * out whatever is left */
    const lastSecond =
      takeBpm !== NO_BEAT && shouldHearBeat() ? MAX_RECORDING_MS / 1000 : 0
    for (let tick = -COUNT_IN_TICKS; tick * tickSeconds < lastSecond; tick++) {
      const tickAt = startsAt + tick * tickSeconds
      if (takeBpm === NO_BEAT) playPlainTick(context, volume.input, tickAt)
      else {
        /* Beat 1 is at 0:00; the count-in is below it */
        const isFirstBeat = tick % BEATS_PER_BAR === 0
        playBeatTick(context, volume.input, tickAt, isFirstBeat)
      }
    }
    const voices = createTrackVoices(context, volume.input)
    if (shouldHearTracks()) voices.start(tracks(), startsAt)

    readSeconds = () =>
      context.currentTime - startsAt - readOutputLatencySeconds(context)
    countIn.value = COUNT_IN_TICKS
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
    beat.value = null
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
    beat: readonly(beat),
    positionMs: readonly(positionMs),
    start,
    stop,
  }
}
