import { toAccidentalGlyph } from '@/utils/noteUtils'

/* Suppress preview indicator for this long after a tone is played */
const IDLE_DEAF_PERIOD_MS = 1000

type IdlePreviewOptions = {
  isGameActive: Ref<boolean> | ComputedRef<boolean>
  isPlayingSequence?: Ref<boolean> | ComputedRef<boolean>
  isEnabled?: Ref<boolean> | WritableComputedRef<boolean>
  /* Gate the raw* refs against one- or two-frame noise spikes (see
   * usePitchDetection's rejectSpikes). For a caller that shows the raw
   * reading itself, such as the Voice Tuner, so a 20 ms C6 blip during a held
   * D#3 never reaches the screen. stableNoteInfo has its own guard. */
  rejectSpikes?: boolean
}

export function useIdlePreview(options: IdlePreviewOptions) {
  const { isGameActive, isPlayingSequence, isEnabled } = options

  const { state: micPermission, requestPermission } = useMicrophonePermission()

  /* softRawAudio — NS/AGC off so a held preview note registers, EC kept on
   * because idle screens can play a reference tone through the speaker while the
   * preview mic listens (IDLE_DEAF_PERIOD_MS masks the overlap).
   * rescueNoisyFrames — a preview shows how loud you sing next to the note, so
   * a soft low note must not lose its name to the mic's hiss. */
  const detection = usePitchDetection({
    softRawAudio: true,
    rescueNoisyFrames: true,
    rejectSpikes: options.rejectSpikes,
  })

  /* A noise blip can read as a clean, far-off pitch for a frame or two; the
   * stabilizer keeps the line on the sung note until a change has held. */
  const { stableNoteInfo } = useStablePitch({
    noteInfo: detection.noteInfo,
    isClean: detection.isClean,
  })

  const isDeaf = ref(false)
  let deafTimer: ReturnType<typeof setTimeout> | null = null

  function triggerDeafPeriod() {
    if (deafTimer) clearTimeout(deafTimer)

    isDeaf.value = true
    deafTimer = setTimeout(() => {
      isDeaf.value = false
      deafTimer = null
    }, IDLE_DEAF_PERIOD_MS)
  }

  const previewMidi = computed(() => {
    if (isDeaf.value || isPlayingSequence?.value) return null
    if (isEnabled !== undefined && !isEnabled.value) return null

    return stableNoteInfo.value?.midiNote ?? null
  })

  const previewFrequency = computed(() => {
    if (previewMidi.value === null) return null

    return stableNoteInfo.value?.frequency ?? null
  })

  /* The stabilizer only emits clean pitches, so no separate clean check. */
  const previewNoteLabel = computed(() => {
    if (previewMidi.value === null) return null

    const info = stableNoteInfo.value
    if (!info) return null

    return toAccidentalGlyph(`${info.note}${info.octave}`)
  })

  const isPreviewListening = computed(() => detection.isListening.value)

  const shouldListen = computed(
    () =>
      !isGameActive.value &&
      micPermission.value === 'granted' &&
      (isEnabled === undefined || isEnabled.value),
  )

  watch(
    shouldListen,
    async (active) => {
      if (active) {
        await detection.start()
      } else {
        detection.stop()
      }
    },
    { immediate: true },
  )

  /* Request microphone permission when the user toggles preview on */
  if (isEnabled !== undefined) {
    watch(
      () => isEnabled.value,
      async (enabled) => {
        if (enabled && micPermission.value !== 'granted') {
          await requestPermission()
          if (micPermission.value === 'denied') {
            isEnabled.value = false
          }
        }
      },
    )
  }

  onUnmounted(() => {
    detection.stop()
    if (deafTimer) {
      clearTimeout(deafTimer)
      deafTimer = null
    }
  })

  return {
    previewMidi,
    previewFrequency,
    previewNoteLabel,
    isPreviewListening,
    micPermission,
    triggerDeafPeriod,
    /* Raw detection refs — callers that want stabilization can pipe these
     * through useStablePitch. Exposed as read-only to prevent external mutation. */
    rawNoteInfo: detection.noteInfo,
    rawIsClean: detection.isClean,
    rawFrequency: detection.frequency,
    rawClarity: detection.clarity,
    rawLevel: detection.level,
    rawPeakLevel: detection.peakLevel,
  }
}
