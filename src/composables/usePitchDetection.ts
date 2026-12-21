import type { NoteInfo } from '@/utils/noteUtils'
import { frequencyToNote } from '@/utils/noteUtils'
import { createMicOpener } from '@/utils/micOpener'
import { createJumpGate, smoothPitch } from '@/utils/pitchSmoothing'
import { PitchDetector } from 'pitchy'

/*
 * Pitch clarity gate — autocorrelation confidence from the pitchy library.
 * Typical range is 0.8–0.95. The 0.90 default (raised from 0.85) rejects the
 * breath, note-decay and room-tone signals the detector otherwise reports with
 * just enough confidence — those caused a held note's tail to be mistaken for
 * a fast descending slide. Trade-off: very soft/breathy singing needs
 * marginally more support before it registers.
 *
 * The default is now a user-tunable global setting (see useSettings.ts).
 * Callers can still override per-instance via the `clarityThreshold` option —
 * e.g. SingFly passes a low SINGFLY_CLARITY_THRESHOLD (well under this
 * default) so soft/breathy singing still flies its tone→height bird, while
 * breath/room tone stays gated out and can't false-crash the round.
 */

type UsePitchDetectionOptions = {
  /* Minimum autocorrelation confidence to accept a frame's pitch. Below it the
   * frame reports no pitch (frequency/noteInfo null, isClean false). When
   * omitted, falls back to the global user setting (useSettings). */
  clarityThreshold?: number
  /* Override the onset debounce (ms a clean signal must hold before a pitch is
   * reported). Lower = snappier note re-onset for fast melodies, at the cost of
   * more attack-transient flicker. Defaults to ONSET_DEBOUNCE_MS. */
  onsetDebounceMs?: number
  /* Request a RAW mic stream — echo cancellation, noise suppression and auto
   * gain control OFF. The browser defaults (all on) actively degrade pitch
   * detection: noise suppression treats a sustained tone as background hiss and
   * gates it, AGC ducks steady notes, and echo cancellation erases any sound the
   * device itself is playing. Use for singing/pitch games where the input is a
   * held musical tone. Leave off for games that play reference tones through the
   * speaker while listening (they rely on echo cancellation + deaf windows).
   * Accepts a ref/getter, read on each start(), for a game whose playback is a
   * toggle (Sing the Keys' melody guide). */
  rawAudio?: MaybeRefOrGetter<boolean>
  /* The two clear wins for sung-tone detection (noise suppression + auto gain
   * control OFF) while KEEPING echo cancellation ON. For games that play
   * reference tones through the speaker while listening — softer/steadier notes
   * register, but the mic still rejects the device's own playback. Ignored when
   * `rawAudio` is set (rawAudio is the stronger, EC-off variant). */
  softRawAudio?: MaybeRefOrGetter<boolean>
  /* Expected pitch band in Hz (e.g. the melody's range ± a semitone). Clean
   * frames OUTSIDE the band are still reported (frequency/noteInfo/isClean from
   * the raw pitch — the caller keeps full visual feedback) but bypass the EMA
   * smoothing, so a stray octave/harmonic misdetection can't drag the smoothed
   * pitch out of tolerance mid-note. Pass refs/getters when the band changes
   * between runs. Omit for no band (every clean frame is smoothed). */
  bandMinFrequency?: MaybeRefOrGetter<number>
  bandMaxFrequency?: MaybeRefOrGetter<number>
  /* Low-pass the mic at this frequency (Hz) before detection. For a game that
   * plays a sound above the voice band while listening (Sing the Keys'
   * metronome tick): the filter takes that sound out of the signal, while the
   * voice — whose pitch is carried by its fundamental and lower harmonics —
   * passes untouched. Omit for no filter. */
  lowPassHz?: number
  /* Highest pitch (Hz) that counts. Defaults to MAX_FREQUENCY, which keeps
   * whistles, sibilance and harmonic misreads above the singing range out of
   * the games. The Voice Range Finder raises it to reach C7. */
  maxFrequency?: number
  /* Frequency of A4 that note names and cents are measured against. Defaults to
   * 440. The tuner moves it to follow recordings that sit off concert pitch. */
  referenceA4?: MaybeRefOrGetter<number>
  /* Hold the last pitch through one- or two-frame jumps of more than a
   * semitone, which background noise causes and a voice can't make (see
   * JUMP_CONFIRM_MS). A real jump shows once it holds, a little later. */
  rejectSpikes?: boolean
  /* Read a frame again with the hiss filtered out when its own reading fails
   * the clarity gate. Clarity drops with noise at any frequency, so on a phone
   * mic a soft low note could fill half the volume bar and still show no note.
   * A frame that passes is kept as it is, so this only ever adds readings. See
   * RESCUE_LOW_PASS_HZ. */
  rescueNoisyFrames?: boolean
  /* Listening always stops while the tab is hidden. Defaults to true: it starts
   * again on return. The Pitch Detector turns this off, because starting again
   * would replace the singer's saved recording without them asking. */
  resumeOnVisible?: boolean
}

/* Linear Q of the two stages of a 4th-order Butterworth low-pass: flat below
 * the cutoff, 24 dB per octave above it. */
const LOW_PASS_STAGE_QS = [0.5412, 1.3066]

/* Practical singing range: ~B1 (60 Hz) to ~F#6 (1500 Hz), covering bass to soprano. */
export const MIN_FREQUENCY = 60
export const MAX_FREQUENCY = 1500

/* The second reading hears nothing above the detector's own ceiling: the hiss
 * there says nothing about the pitch. On soft male notes from C2 to A#2 with
 * hiss 8 dB below the voice, frames with the right note went from 13% to 96%. */
const RESCUE_LOW_PASS_HZ = MAX_FREQUENCY
/* pitchy takes the first peak within this share of the highest one. Without
 * the upper harmonics the peak an octave up comes closer to the real one, so
 * the second reading is stricter than pitchy's default of 0.9. */
const RESCUE_PEAK_SHARE = 0.95

/* ms to hold a clean signal before reporting onset — avoids transient flicker on note attacks */
export const ONSET_DEBOUNCE_MS = 40

function connectLowPass(
  context: AudioContext,
  source: AudioNode,
  cutoffHz: number,
): AudioNode {
  let node = source
  for (const stageQ of LOW_PASS_STAGE_QS) {
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = cutoffHz
    // A low-pass biquad takes its Q in decibels, not as a linear value
    filter.Q.value = 20 * Math.log10(stageQ)
    node.connect(filter)
    node = filter
  }

  return node
}

export function usePitchDetection(options: UsePitchDetectionOptions = {}) {
  const { clarityThreshold: globalClarity } = useSettings()
  /* Precedence: explicit option arg → global user setting → default.
   * `??` (not `||`) so SingFly's explicit 0 still wins (0 is not nullish). */
  const clarityThreshold = computed(
    () => options.clarityThreshold ?? globalClarity.value,
  )
  const onsetDebounceMs = options.onsetDebounceMs ?? ONSET_DEBOUNCE_MS
  const maxFrequency = options.maxFrequency ?? MAX_FREQUENCY

  const { t } = useI18n()
  const frequency = ref<number | null>(null)
  const noteInfo = ref<NoteInfo | null>(null)
  const clarity = ref(0)
  /* How loud the mic signal is: RMS of the frame, 0–1. Reported for every
   * frame, so a caller can tell sound with no clean pitch (breath, a croaky
   * note) from silence. */
  const level = ref(0)
  /* The frame's loudest sample, 0–1: at 1 the mic has cut the sound off. */
  const peakLevel = ref(0)
  const isListening = ref(false)
  const isClean = ref(false)
  const error = ref<string | null>(null)

  let audioContext: AudioContext | null = null
  let analyserNode: AnalyserNode | null = null
  let rescueAnalyserNode: AnalyserNode | null = null
  let rescueDetector: PitchDetector<Float32Array<ArrayBuffer>> | null = null
  let rescueInput: Float32Array<ArrayBuffer> | null = null
  const mic = createMicOpener()
  let animationFrameId: number | null = null
  let smoothedFrequency: number | null = null
  const jumpGate = options.rejectSpikes ? createJumpGate() : null
  // Tracks the last detected MIDI note to apply hysteresis in frequencyToNote
  let prevMidi: number | undefined = undefined
  let cleanSinceTimestamp: number | null = null
  let wasListeningBeforeHidden = false

  function handleVisibilityChange() {
    if (document.hidden) {
      if (isListening.value) {
        wasListeningBeforeHidden = options.resumeOnVisible ?? true
        stop()
      }
    } else {
      if (wasListeningBeforeHidden) {
        wasListeningBeforeHidden = false
        start()
      }
    }
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  })

  /* onUnmounted, not onScopeDispose: a display below may still save its take
   * as it unmounts, while the mic is listening */
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    stop()
  })

  function isUsable(pitch: number, detectedClarity: number) {
    return (
      detectedClarity >= clarityThreshold.value &&
      pitch >= MIN_FREQUENCY &&
      pitch <= maxFrequency
    )
  }

  /* The frame's pitch and clarity, from the filtered copy when only that one
   * is usable (see rescueNoisyFrames) */
  function readPitch(
    detector: PitchDetector<Float32Array<ArrayBuffer>>,
    input: Float32Array<ArrayBuffer>,
    sampleRate: number,
  ): [number, number] {
    const reading = detector.findPitch(input, sampleRate)
    if (
      isUsable(...reading) ||
      !rescueAnalyserNode ||
      !rescueDetector ||
      !rescueInput
    ) {
      return reading
    }

    rescueAnalyserNode.getFloatTimeDomainData(rescueInput)
    const rescued = rescueDetector.findPitch(rescueInput, sampleRate)

    return isUsable(...rescued) ? rescued : reading
  }

  function detectPitch(
    detector: PitchDetector<Float32Array<ArrayBuffer>>,
    input: Float32Array<ArrayBuffer>,
    sampleRate: number,
  ) {
    analyserNode!.getFloatTimeDomainData(input)
    const [pitch, detectedClarity] = readPitch(detector, input, sampleRate)

    clarity.value = Math.round(detectedClarity * 100) / 100 // round to 2 decimal places

    let sumOfSquares = 0
    let peak = 0
    for (const sample of input) {
      sumOfSquares += sample * sample
      peak = Math.max(peak, Math.abs(sample))
    }
    /* 3 decimals, so a quiet room settles on one value instead of changing
     * the refs every frame */
    peakLevel.value = Math.round(peak * 1000) / 1000
    level.value =
      Math.round(Math.sqrt(sumOfSquares / input.length) * 1000) / 1000

    if (isUsable(pitch, detectedClarity)) {
      const now = performance.now()
      const acceptedPitch = jumpGate ? jumpGate.push(pitch, now) : pitch
      /* An unconfirmed jump leaves every reading as it was, so consumers see
       * the last pitch held rather than the spike */
      if (acceptedPitch === null) {
        scheduleNextFrame(detector, input, sampleRate)

        return
      }

      /* Out-of-band pitches (see bandMinFrequency docs) are reported raw and
       * skip the EMA entirely, so one harmonic glitch frame can't pollute the
       * smoothed in-band stream. */
      const isInBand =
        acceptedPitch >= toValue(options.bandMinFrequency ?? MIN_FREQUENCY) &&
        acceptedPitch <= toValue(options.bandMaxFrequency ?? maxFrequency)

      let reportedFrequency = acceptedPitch
      if (isInBand) {
        smoothedFrequency = smoothPitch(smoothedFrequency, acceptedPitch)
        reportedFrequency = smoothedFrequency
      }

      if (cleanSinceTimestamp === null) {
        cleanSinceTimestamp = now
      }

      if (now - cleanSinceTimestamp >= onsetDebounceMs) {
        frequency.value = Math.round(reportedFrequency * 10) / 10 // 0.1 Hz precision
        const detected = frequencyToNote(
          reportedFrequency,
          prevMidi,
          toValue(options.referenceA4),
        )
        noteInfo.value = detected
        prevMidi = detected?.midiNote
        isClean.value = true
      }
    } else {
      cleanSinceTimestamp = null
      smoothedFrequency = null
      jumpGate?.reset()
      frequency.value = null
      noteInfo.value = null
      isClean.value = false
    }

    scheduleNextFrame(detector, input, sampleRate)
  }

  function scheduleNextFrame(
    detector: PitchDetector<Float32Array<ArrayBuffer>>,
    input: Float32Array<ArrayBuffer>,
    sampleRate: number,
  ) {
    if (!isListening.value) return

    animationFrameId = requestAnimationFrame(() =>
      detectPitch(detector, input, sampleRate),
    )
  }

  /* rawAudio: EC+NS+AGC off (silent games — nothing plays while listening).
   * softRawAudio: NS+AGC off but EC kept on (games that play reference tones
   * while listening, so the mic still rejects their own playback). Default true
   * = browser defaults (all on). */
  function resolveAudioConstraints(): MediaStreamConstraints['audio'] {
    if (toValue(options.rawAudio)) {
      return {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      }
    }

    if (toValue(options.softRawAudio)) {
      return {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      }
    }

    return true
  }

  async function start(): Promise<boolean> {
    if (isListening.value) return true

    error.value = null

    try {
      const mediaStream = await mic.open({ audio: resolveAudioConstraints() })
      /* Stopped, left, or taken over by a newer start() while it opened */
      if (!mediaStream) return false

      audioContext = new AudioContext()
      analyserNode = audioContext.createAnalyser()
      // 2048-sample FFT: ~46 ms window at 44.1 kHz — good pitch resolution with low latency
      analyserNode.fftSize = 2048

      let micNode: AudioNode = audioContext.createMediaStreamSource(mediaStream)
      if (options.lowPassHz !== undefined) {
        micNode = connectLowPass(audioContext, micNode, options.lowPassHz)
      }
      micNode.connect(analyserNode)

      if (options.rescueNoisyFrames) {
        rescueAnalyserNode = audioContext.createAnalyser()
        rescueAnalyserNode.fftSize = analyserNode.fftSize
        connectLowPass(audioContext, micNode, RESCUE_LOW_PASS_HZ).connect(
          rescueAnalyserNode,
        )
        rescueDetector = PitchDetector.forFloat32Array(analyserNode.fftSize)
        rescueDetector.clarityThreshold = RESCUE_PEAK_SHARE
        rescueInput = new Float32Array(analyserNode.fftSize)
      }

      const detector = PitchDetector.forFloat32Array(analyserNode.fftSize)
      const input = new Float32Array(analyserNode.fftSize)

      isListening.value = true
      detectPitch(detector, input, audioContext.sampleRate)

      return true
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t('errors.microphoneAccess')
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
      audioContext.close()
      audioContext = null
    }

    analyserNode = null
    rescueAnalyserNode = null
    rescueDetector = null
    rescueInput = null
    smoothedFrequency = null
    jumpGate?.reset()
    cleanSinceTimestamp = null
    prevMidi = undefined
    frequency.value = null
    noteInfo.value = null
    clarity.value = 0
    level.value = 0
    peakLevel.value = 0
    isClean.value = false
  }

  return {
    frequency: readonly(frequency),
    noteInfo: readonly(noteInfo),
    clarity: readonly(clarity),
    level: readonly(level),
    peakLevel: readonly(peakLevel),
    isListening: readonly(isListening),
    isClean: readonly(isClean),
    error: readonly(error),
    start,
    stop,
  }
}
