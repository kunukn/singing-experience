import { useEventListener, useIntervalFn, useWakeLock } from '@vueuse/core'

import { acquireMicStream, releaseMicStream } from '@/utils/microphoneStream'

import {
  createSampleCollector,
  loadPcmCaptureProcessor,
  PCM_CAPTURE_PROCESSOR,
  type SampleCollector,
} from './pcmCapture'
import { useRecordingBitDepth } from './recordingQuality'
import { trimSilence } from './trimSilence'
import { encodeWav, type WavBitDepth } from './wavEncoder'

/* Most takes are a few seconds, so the cap pays for lossless WAV: at 48 kHz
 * about 5.8 MB a minute at 16-bit, 8.6 MB at 24-bit. */
export const MAX_RECORDING_MS = 60 * 1000
const CLOCK_TICK_MS = 200
/* Closing the context cuts what a lead-in still plays, so it waits for the
 * lead-in's fade */
const LEAD_IN_CLOSE_DELAY_MS = 40

/* Nothing plays while recording, so the voice can be captured unprocessed:
 * noise suppression treats a held tone as hiss and auto gain ducks it. */
const RECORDING_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
}

export type RecorderStatus = 'idle' | 'starting' | 'recording'
export type RecordingStopReason = 'user' | 'limit' | 'interrupted'
/* Uploaded takes come from a file of unknown origin, not this recorder. */
export type TakeOrigin = 'recorded' | 'uploaded'
export type RecorderErrorKey =
  | 'errors.microphoneDenied'
  | 'errors.microphoneAccess'
  | 'songAnalyser.notSupported'
  | 'songAnalyser.emptyTake'

export type Take = {
  blob: Blob
  mimeType: string
  recordedAt: Date
  stopReason: RecordingStopReason
  /* The browser kept auto gain on, so loudness can't be trusted in analysis. */
  hasAutoGain: boolean
  source: TakeOrigin
}

function isCaptureSupported() {
  return (
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined'
  )
}

/* A take's samples as recorded */
export type RecordedSound = { samples: Float32Array; sampleRate: number }

/*
 * Sound played in the recorder's own AudioContext, before the take and through
 * it: a count-in, or other tracks to sing along to. Sharing the context means
 * sharing its clock, so the take lines up with what was played.
 */
export type LeadIn = {
  /* Context time at which the take begins. The mic is on before that, but what
   * it hears is dropped, and the status stays 'starting'. */
  startsAt: number
  /* How long sound takes to get out of the speakers and back in through the
   * mic. Asked for as the take begins and cut from its front, so a note sung
   * on the beat lands on the beat. */
  readLatencySeconds: () => number
  /* Fade out: the context closes LEAD_IN_CLOSE_DELAY_MS later */
  stop: () => void
}

type VoiceRecorderOptions = {
  /* Where a finished take goes. The Song Analyser's store unless a program
   * keeps its own. */
  onTake?: (take: Take, sound: RecordedSound) => void
  /* Called once the mic is open */
  createLeadIn?: (context: AudioContext, stream: MediaStream) => LeadIn
  /* Keeps the quiet before and after the singing, for a program where the
   * take's timing matters */
  shouldKeepSilence?: boolean
}

export function useVoiceRecorder({
  onTake,
  createLeadIn,
  shouldKeepSilence = false,
}: VoiceRecorderOptions = {}) {
  const status = ref<RecorderStatus>('idle')
  const elapsedMs = ref(0)
  const errorKey = ref<RecorderErrorKey | null>(null)
  /* The open mic, for live feedback while recording. Not wrapped in readonly():
   * Web Audio refuses a proxied MediaStream. */
  const liveStream = shallowRef<MediaStream | null>(null)

  /* Not setTake itself: its second argument is a spot, not the sound */
  const voiceTakeStore = onTake ? null : useVoiceTakeStore()
  const handleTake =
    onTake ?? ((take: Take) => void voiceTakeStore?.setTake(take))
  const wakeLock = useWakeLock()
  const bitDepth = useRecordingBitDepth()

  let audioContext: AudioContext | null = null
  let micSource: MediaStreamAudioSourceNode | null = null
  let captureNode: AudioWorkletNode | null = null
  /* Aborting it removes the capture node's message listener. */
  let captureListeners: AbortController | null = null
  let stream: MediaStream | null = null
  let collector: SampleCollector | null = null
  let leadIn: LeadIn | null = null
  let leadInTimer: ReturnType<typeof setTimeout> | undefined
  let latencySeconds = 0
  let startedAtMs = 0
  let hasAutoGain = false
  /* Read when the take starts, so the setting can't change one mid-take. */
  let takeBitDepth: WavBitDepth = bitDepth.value
  let isDisposed = false

  const clock = useIntervalFn(
    () => {
      elapsedMs.value = performance.now() - startedAtMs
      if (elapsedMs.value >= MAX_RECORDING_MS) requestStop('limit')
    },
    CLOCK_TICK_MS,
    { immediate: false },
  )

  function closeContext(context: AudioContext) {
    const close = () => void context.close().catch(() => {})
    if (!leadIn) {
      close()

      return
    }

    clearTimeout(leadInTimer)
    leadIn.stop()
    setTimeout(close, LEAD_IN_CLOSE_DELAY_MS)
  }

  function releaseResources() {
    clock.pause()
    void wakeLock.release().catch(() => {})
    captureListeners?.abort()
    captureNode?.disconnect()
    micSource?.disconnect()
    if (audioContext) closeContext(audioContext)
    if (stream) releaseMicStream(stream)

    leadIn = null
    audioContext = null
    micSource = null
    captureNode = null
    captureListeners = null
    stream = null
    collector = null
    liveStream.value = null
  }

  /*
   * Finishes at once: the samples are already here, so unlike MediaRecorder
   * there is no stop event to wait for. The last few milliseconds still in
   * flight from the audio thread are dropped, inside the trimmed tail.
   */
  function requestStop(reason: RecordingStopReason) {
    /* Stopped before the take began: there is nothing to keep */
    if (status.value === 'starting' && leadIn) {
      cancel()

      return
    }
    if (status.value !== 'recording' || !collector || !audioContext) return

    elapsedMs.value = performance.now() - startedAtMs
    const { sampleRate } = audioContext
    const samples = collector
      .join()
      .subarray(Math.round(latencySeconds * sampleRate))

    /* Before the take is set: iOS plays back at quiet call level until the mic
     * is released. */
    releaseResources()
    status.value = 'idle'

    if (samples.length === 0) {
      errorKey.value = 'songAnalyser.emptyTake'

      return
    }

    handleTake(
      {
        blob: encodeWav(
          shouldKeepSilence ? samples : trimSilence(samples, sampleRate),
          sampleRate,
          takeBitDepth,
        ),
        mimeType: 'audio/wav',
        recordedAt: new Date(),
        stopReason: reason,
        hasAutoGain,
        source: 'recorded',
      },
      { samples, sampleRate },
    )
  }

  async function start() {
    if (status.value !== 'idle') return

    errorKey.value = null
    if (!isCaptureSupported()) {
      errorKey.value = 'songAnalyser.notSupported'

      return
    }

    status.value = 'starting'

    /* Created before awaiting the mic, so iOS counts it as started by the tap
     * on Record and lets it run. */
    const context = new AudioContext()
    audioContext = context
    const processorReady = loadPcmCaptureProcessor(context).then(
      () => true,
      () => false,
    )

    try {
      stream = await acquireMicStream({ audio: RECORDING_CONSTRAINTS })
    } catch (error) {
      releaseResources()
      errorKey.value =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'errors.microphoneDenied'
          : 'errors.microphoneAccess'
      status.value = 'idle'

      return
    }

    /* Opening the mic can pause the context on iOS while its audio session
     * switches to recording. */
    const [isProcessorReady] = await Promise.all([
      processorReady,
      context.resume().catch(() => {}),
    ])

    /* Left the page while the permission prompt was open. */
    if (isDisposed) {
      releaseResources()

      return
    }

    if (!isProcessorReady) {
      releaseResources()
      errorKey.value = 'songAnalyser.notSupported'
      status.value = 'idle'

      return
    }

    const [track] = stream.getAudioTracks()
    hasAutoGain = track?.getSettings().autoGainControl === true
    takeBitDepth = bitDepth.value

    const activeCollector = createSampleCollector(
      Math.round((context.sampleRate * MAX_RECORDING_MS) / 1000),
    )
    collector = activeCollector
    micSource = context.createMediaStreamSource(stream)
    /* One explicit input channel: Web Audio mixes a stereo mic down to mono. */
    captureNode = new AudioWorkletNode(context, PCM_CAPTURE_PROCESSOR, {
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    captureListeners = new AbortController()
    let activeLeadIn: LeadIn | null
    try {
      activeLeadIn = createLeadIn?.(context, stream) ?? null
    } catch (error) {
      /* A bug, so it is passed on, but not with the mic left open */
      releaseResources()
      errorKey.value = 'songAnalyser.emptyTake'
      status.value = 'idle'

      throw error
    }
    leadIn = activeLeadIn
    captureNode.port.addEventListener(
      'message',
      (event: MessageEvent<Float32Array | number>) => {
        if (typeof event.data === 'number') {
          if (!activeLeadIn) return

          activeCollector.skip(
            Math.round(activeLeadIn.startsAt * context.sampleRate) - event.data,
          )
        } else if (!activeCollector.append(event.data)) requestStop('limit')
      },
      { signal: captureListeners.signal },
    )
    /* Unlike the onmessage setter, addEventListener leaves the port closed:
     * without start() no samples arrive and every take comes out empty. */
    captureNode.port.start()
    captureNode.addEventListener('processorerror', () =>
      requestStop('interrupted'),
    )
    micSource.connect(captureNode)
    /* Silent, but a node must lead to the destination to be sure it runs. */
    captureNode.connect(context.destination)

    /* A call, Siri or backgrounding on iOS silences or ends the track, or
     * suspends the context. Keep what was sung rather than recording a gap. */
    track?.addEventListener('ended', () => requestStop('interrupted'))
    track?.addEventListener('mute', () => requestStop('interrupted'))
    context.addEventListener('statechange', () => {
      /* Its own close comes late after a lead-in: not the next take's stop */
      if (audioContext === context && context.state !== 'running') {
        requestStop('interrupted')
      }
    })

    elapsedMs.value = 0
    liveStream.value = stream
    /* Long takes would otherwise end when the phone's screen sleeps. Best
     * effort: some browsers refuse, and recording still works. */
    void wakeLock.request('screen').catch(() => {})

    if (activeLeadIn) {
      leadInTimer = setTimeout(
        beginTake,
        Math.max(0, activeLeadIn.startsAt - context.currentTime) * 1000,
      )
    } else {
      beginTake()
    }
  }

  function beginTake() {
    latencySeconds = leadIn?.readLatencySeconds() ?? 0
    startedAtMs = performance.now()
    status.value = 'recording'
    clock.resume()
  }

  function stop() {
    requestStop('user')
  }

  /* Throws away what was sung: no take is handed over, so the one before it
   * stays. Also ends a lead-in. */
  function cancel() {
    const isLeadingIn = status.value === 'starting' && leadIn !== null
    if (status.value !== 'recording' && !isLeadingIn) return

    releaseResources()
    status.value = 'idle'
  }

  useEventListener(window, 'pagehide', () => requestStop('interrupted'))

  onScopeDispose(() => {
    isDisposed = true
    /* Leaving mid-take keeps what was sung. */
    requestStop('interrupted')
    releaseResources()
  })

  return {
    status: readonly(status),
    elapsedMs: readonly(elapsedMs),
    errorKey: readonly(errorKey),
    liveStream,
    start,
    stop,
    cancel,
  }
}
