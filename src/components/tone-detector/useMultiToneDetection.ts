import type { DetectedTone } from '@/components/tone-detector/toneDetectionTypes'
import { frequencyToNote } from '@/utils/noteUtils'
import { createMicOpener } from '@/utils/micOpener'
import { createBandSplitLanes } from './bandSplitLanes'
import { mergeDuetTones } from './duetMerge'
import { createSeriesVoiceTracker } from '@/utils/partialDrift'
import { detectFundamentals } from './toneDetection'
import type { ToneDetectorProfile } from './toneDetectorProfiles'
import {
  byDisplayPriority,
  updateToneTracks,
  type ToneTrack,
} from './toneTracking'

/* ms to hold a tone before reporting onset — avoids transient flicker on brief sounds */
const ONSET_DEBOUNCE_MS = 40

/* ±30 cents — only report a note when the frequency is within ~1.7% of perfect pitch */
const MAX_CENTS_DEVIATION = 30

/*
 * The browser's voice-call processing, all off. Noise suppression is built to
 * remove steady sound that isn't speech, and a held chord fading out is exactly
 * that; automatic gain would pump the level the sliders are measured against.
 * Echo cancellation can go too: this page plays nothing while it listens.
 */
const RAW_AUDIO: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
}

type ToneDetectionConfig = {
  sensitivity: Readonly<Ref<number>>
  noiseGate: Readonly<Ref<number>>
  profile: Readonly<Ref<ToneDetectorProfile>>
}

export function useMultiToneDetection(config: ToneDetectionConfig) {
  const { t } = useI18n()
  const { sensitivity, noiseGate, profile } = config
  const { clarityThreshold } = useSettings()

  const detectedTones = ref<DetectedTone[]>([])
  const isListening = ref(false)
  const error = ref<string | null>(null)

  let audioContext: AudioContext | null = null
  let analyserNode: AnalyserNode | null = null
  const mic = createMicOpener()
  let animationFrameId: number | null = null
  let bandSplit: ReturnType<typeof createBandSplitLanes> | null = null
  let seriesVoice: ReturnType<typeof createSeriesVoiceTracker> | null = null
  let tracks: ToneTrack[] = []
  let wasListeningBeforeHidden = false

  /* Float32Array<ArrayBuffer>, not plain Float32Array: getFloatFrequencyData
   * rejects the ArrayBufferLike-widened form. */
  function detect(
    spectrum: Float32Array<ArrayBuffer>,
    sampleRate: number,
    fftSize: number,
  ) {
    const fundamentals = detectFundamentals(spectrum, sampleRate, fftSize, {
      sensitivity: sensitivity.value,
      noiseGate: noiseGate.value,
      maxTones: profile.value.maxTones,
    })

    const now = performance.now()
    const spectralHz = fundamentals.map((peak) => peak.frequency)
    const lowestHz = spectralHz.length > 0 ? Math.min(...spectralHz) : null
    const frequencies =
      bandSplit && seriesVoice
        ? mergeDuetTones(
            spectralHz,
            bandSplit.read(clarityThreshold.value, now, lowestHz),
            seriesVoice.read(spectrum, sampleRate, fftSize, lowestHz, now),
          )
        : spectralHz

    /* Match this frame's fundamentals onto the running tracks and smooth them,
     * so a note with vibrato keeps one identity instead of flickering between
     * neighbouring semitones. A sustained note dips under the threshold for the
     * odd frame; without the release window its card would vanish and have to
     * re-earn ONSET_DEBOUNCE_MS, which reads as flicker. */
    tracks = updateToneTracks(tracks, frequencies, now).filter(
      (track) => now - track.lastSeenAt <= profile.value.releaseMs,
    )

    const tones: DetectedTone[] = []
    const seenMidi = new Set<number>()

    /* At most maxTones cards, the tones heard this frame first — see
     * byDisplayPriority. */
    for (const track of byDisplayPriority(tracks, now)) {
      /* Named from the smoothed frequency, with the track's own previous note
       * as the hysteresis reference. */
      const info = frequencyToNote(track.smoothedFrequency, track.previousMidi)
      if (!info) continue

      track.previousMidi = info.midiNote

      if (now - track.firstSeenAt < ONSET_DEBOUNCE_MS) continue
      /* Two tracks can smooth onto the same note — keep the first. */
      if (seenMidi.has(info.midiNote)) continue
      if (tones.length >= profile.value.maxTones) continue

      seenMidi.add(info.midiNote)
      tones.push({
        ...info,
        isClean: Math.abs(info.cents) <= MAX_CENTS_DEVIATION,
      })
    }

    /* Sorted by MIDI note ascending (low to high). */
    detectedTones.value = tones.sort((a, b) => a.midiNote - b.midiNote)

    if (isListening.value) {
      animationFrameId = requestAnimationFrame(() =>
        detectLoop(spectrum, sampleRate, fftSize),
      )
    }
  }

  function detectLoop(
    spectrum: Float32Array<ArrayBuffer>,
    sampleRate: number,
    fftSize: number,
  ) {
    analyserNode!.getFloatFrequencyData(spectrum)
    detect(spectrum, sampleRate, fftSize)
  }

  async function start(): Promise<boolean> {
    if (isListening.value) return true

    error.value = null

    try {
      const mediaStream = await mic.open({ audio: RAW_AUDIO })
      /* Stopped, left, or taken over by a newer start() while it opened */
      if (!mediaStream) return false

      audioContext = new AudioContext()
      analyserNode = audioContext.createAnalyser()
      /* Larger than pitch detection's 2048, to separate close tones — see
       * toneDetectorProfiles for each tab's size */
      analyserNode.fftSize = profile.value.fftSize
      // Light temporal smoothing (0.2) — reduces flicker while keeping transient response
      analyserNode.smoothingTimeConstant = 0.2

      const source = audioContext.createMediaStreamSource(mediaStream)
      source.connect(analyserNode)
      bandSplit = profile.value.bandSplit
        ? createBandSplitLanes(audioContext, source)
        : null
      seriesVoice = profile.value.bandSplit ? createSeriesVoiceTracker() : null

      const spectrum = new Float32Array(analyserNode.frequencyBinCount)

      isListening.value = true
      detectLoop(spectrum, audioContext.sampleRate, analyserNode.fftSize)

      return true
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : t('errors.microphoneAccess')
      error.value = message
      useErrorToastStore().addError(message)
      stop()

      return false
    }
  }

  function stop() {
    isListening.value = false

    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }

    mic.close()

    if (audioContext) {
      void audioContext.close()
      audioContext = null
    }

    analyserNode = null
    bandSplit = null
    seriesVoice = null
    tracks = []
    detectedTones.value = []
  }

  /* Release the microphone while the tab is in the background, matching every
   * other detector in the app (see usePitchDetection.ts). */
  function handleVisibilityChange() {
    if (document.hidden) {
      if (isListening.value) {
        wasListeningBeforeHidden = true
        stop()
      }
    } else if (wasListeningBeforeHidden) {
      wasListeningBeforeHidden = false
      void start()
    }
  }

  /* A tab switch changes the FFT size, which needs a fresh analyser and
   * spectrum buffer. Restarting is simplest, and the mic grant is already held,
   * so it is silent. */
  watch(profile, () => {
    if (!isListening.value) return

    stop()
    void start()
  })

  onMounted(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  })

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    stop()
  })

  return {
    detectedTones: readonly(detectedTones),
    isListening: readonly(isListening),
    error: readonly(error),
    start,
    stop,
  }
}
