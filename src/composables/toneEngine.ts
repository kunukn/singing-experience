import { TONE_PLAY_DURATION_S } from '@/constants/toneConstants'
import { frequencyToNoteName } from '@/utils/noteUtils'
import type * as ToneType from 'tone'

export type ToneMode =
  | 'keyboard'
  | 'bell'
  | 'tuning'
  | 'tuning2'
  | 'bass'
  | 'square'
  | 'organ'
  | 'flute'

export type ToneEngine = {
  readonly toneMode: Readonly<Ref<ToneMode>>
  readonly isPlaying: Readonly<Ref<boolean>>
  warmUp: () => Promise<void>
  playTone: (frequencyHz: number, durationS?: number) => Promise<void>
  playToneAt: (frequencyHz: number, durationS: number, whenS: number) => void
  /* Schedules a short, high metronome tick at a precise audio-clock time. Always
   * the same sound: no accent, tone-mode independent. It lies above the pitch
   * detector's range, so it can sound while a mic is listening. */
  playTickAt: (whenS: number) => void
  playBellFeedback: (frequencyHz: number, durationS: number) => Promise<void>
  setToneMode: (mode: ToneMode) => void
  getNow: () => number
  /* Audio-clock time without Tone's look-ahead. For live input (a pressed key),
   * where nothing needs aligning and the look-ahead is pure latency; sequences
   * should keep scheduling from getNow(). */
  getImmediate: () => number
  /* Seconds from getImmediate() to the speaker: the context's own processing
   * plus the device's output path (Bluetooth adds 150–300 ms). 0 where the
   * browser doesn't report it. */
  getOutputLatency: () => number
  scheduleDraw: (callback: () => void, whenS: number) => void
  cancelScheduled: (afterS?: number) => void
  /* (Re)builds a pool of `count` standalone monophonic voices for the current
   * tone mode, used to play multiple melodic lines together (Grace Kelly
   * harmony) with bounded polyphony — one voice per line instead of every note
   * stacking on a single shared PolySynth. */
  setHarmonyVoiceCount: (count: number) => void
  /* Schedules a note on harmony voice `voiceIndex` at a precise audio-clock
   * time. Caller must have awaited warmUp() and called setHarmonyVoiceCount(). */
  playHarmonyVoiceAt: (
    voiceIndex: number,
    frequencyHz: number,
    durationS: number,
    whenS: number,
  ) => void
}

/* Defers AudioContext creation until the first user gesture.
 * A static top-level import would create the AudioContext on page load,
 * which browsers block and warn about before a user gesture. */
let toneModule: typeof ToneType | null = null

async function requireTone(): Promise<typeof ToneType> {
  if (!toneModule) toneModule = await import('tone')
  return toneModule
}

/* Per-mode synth voice configs. Shared by the single shared PolySynth (manual /
 * single-line playback) and the standalone monophonic voices in the harmony
 * pool, so both paths sound identical. */

// dB — extra quiet; square waves are perceptually louder
const SQUARE_OPTIONS = {
  volume: -12,
  oscillator: { type: 'square' },
  // ADSR: snappy attack, moderate sustain — produces a retro chip-tune tone
  envelope: { attack: 0.01, decay: 0.2, sustain: 0.4, release: 0.3 },
} as const

const BELL_OPTIONS = {
  volume: -3, // dB — FM bell with sparse inharmonic partials reads quiet on Android speakers; lift it
  harmonicity: 5.1, // carrier:modulator ratio — non-integer for inharmonic bell overtones
  modulationIndex: 3, // FM depth — higher = brighter/richer partials
  oscillator: { type: 'sine' },
  // ADSR: near-instant attack, long decay/release for a ringing bell tail
  envelope: { attack: 0.001, decay: 1.0, sustain: 0.1, release: 1.5 },
  modulation: { type: 'square' },
  modulationEnvelope: { attack: 0.002, decay: 0.5, sustain: 0.2, release: 0.5 },
} as const

const KEYBOARD_OPTIONS = {
  volume: -6, // dB — FM electric piano sits well around -6
  harmonicity: 1, // 1:1 carrier:modulator → integer overtones, piano-like
  modulationIndex: 8, // moderate FM depth — bell-tinged attack, not metallic
  oscillator: { type: 'sine' },
  // ADSR: snappy attack, medium decay, low sustain → Rhodes-like decay curve
  envelope: { attack: 0.005, decay: 1.2, sustain: 0.1, release: 0.8 },
  modulation: { type: 'sine' },
  // Modulation envelope drops fast → bell-like attack that fades into pure sine
  modulationEnvelope: { attack: 0.002, decay: 0.3, sustain: 0, release: 0.4 },
} as const

const BASS_OPTIONS = {
  volume: -6, // dB — only slightly attenuated; bass needs presence
  oscillator: { type: 'square' },
  // Q 2 = mild resonance peak; -12 dB/oct rolloff for a warm low-end
  filter: { Q: 2, type: 'lowpass', rolloff: -12 },
  // ADSR: quick attack, high sustain for a full bass body
  envelope: { attack: 0.02, decay: 0.3, sustain: 0.7, release: 0.5 },
  /*
   * Filter envelope sweeps the cutoff from baseFrequency (100 Hz)
   * up by 2.5 octaves (~566 Hz) on each note, giving the bass
   * a brief "wah" brightness on attack that settles to warmth.
   */
  filterEnvelope: {
    attack: 0.04,
    decay: 0.2,
    sustain: 0.3,
    release: 0.5,
    baseFrequency: 100,
    octaves: 2.5,
  },
} as const

const TUNING_OPTIONS = {
  /* dB — headroom for overlapping piano keys: 3 stacked sines peak near 0 dBFS
   * (+9.5 dB), so the bus compressor rarely engages. */
  volume: -9,
  oscillator: { type: 'sine' },
  envelope: { attack: 0.01, decay: 0, sustain: 1.0, release: 0.1 },
} as const

const TUNING2_OPTIONS = {
  volume: -3, // dB — the louder tuning variant, 6 dB above `tuning` for mobile speakers; 2 stacked voices peak near +3 dBFS, which the bus compressor evens out
  oscillator: { type: 'sine' },
  envelope: { attack: 0.01, decay: 0, sustain: 1.0, release: 0.1 },
} as const

/*
 * Drawbar-style additive tone: fundamental plus the 2nd–4th harmonics. Phone
 * speakers reproduce these overtones well, so the note carries where a pure
 * sine reads quiet, while the pitch stays fixed (no filter or pitch envelope).
 * Typed outside the `as const` object: Tone wants a mutable number[].
 */
const ORGAN_PARTIALS: number[] = [1, 0.5, 0.3, 0.15]

const ORGAN_OPTIONS = {
  volume: -12, // dB — full sustain stacks in chords: 3 voices peak near -2.5 dBFS, so the bus compressor rarely engages
  oscillator: { type: 'custom', partials: ORGAN_PARTIALS },
  // ADSR: instant attack, no decay, full sustain → steady level for held notes
  envelope: { attack: 0.01, decay: 0, sustain: 1.0, release: 0.15 },
} as const

const FLUTE_OPTIONS = {
  volume: -8, // dB — near-full sustain stacks in chords: 3 voices peak near +1.5 dBFS, which the bus compressor evens out
  oscillator: { type: 'triangle' }, // odd harmonics only, falling fast → soft, breathy "oo"
  // ADSR: soft breath-like attack, settles to a steady near-full sustain
  envelope: { attack: 0.06, decay: 0.1, sustain: 0.9, release: 0.25 },
} as const

/*
 * Peak control for sustained polyphonic buses (tuning, organ, flute, harmony
 * pool). Tone's Limiter
 * hardcodes a 10 ms release, fast enough to follow the 30–70 Hz loudness
 * wobble (beating) of two overlapping sines; that gain modulation adds
 * off-scale sidebands and distortion. A release well above the slowest beat
 * period holds the gain steady across the wobble, so it acts as a smooth
 * level control instead.
 */
const SUSTAIN_BUS_COMPRESSOR = {
  threshold: -1, // dB — ceiling just under full scale
  ratio: 20, // limiter-strength, same as Tone's Limiter
  knee: 0, // dB — hard knee; Tone's default 30 dB soft knee lets peaks pass well over the threshold
  attack: 0.003, // s — catches a new note's onset peak
  release: 0.25, // s — longer than any beat period between piano notes
} as const

/* Seconds a note keeps sounding after its written end — the amplitude
 * envelope's release per mode, read from the configs above so it cannot drift
 * from what actually plays. */
export const TONE_MODE_RELEASE_S: Record<ToneMode, number> = {
  keyboard: KEYBOARD_OPTIONS.envelope.release,
  bell: BELL_OPTIONS.envelope.release,
  tuning: TUNING_OPTIONS.envelope.release,
  tuning2: TUNING2_OPTIONS.envelope.release,
  bass: BASS_OPTIONS.envelope.release,
  square: SQUARE_OPTIONS.envelope.release,
  organ: ORGAN_OPTIONS.envelope.release,
  flute: FLUTE_OPTIONS.envelope.release,
}

/* Stopping a sequence fades the synths out rather than cutting them: 15 ms is
 * too short to hear as a fade but smooths the step that would click. They are
 * disposed once the fade has run, with margin for the timer. */
const CANCEL_FADE_S = 0.015
const CANCEL_DISPOSE_DELAY_MS = 40

type FadeableSynth =
  | ToneType.PolySynth
  | ToneType.MonoSynth
  | ToneType.Synth
  | ToneType.FMSynth

/**
 * Creates a Tone.js-backed audio engine that can play notes.
 * Lazily initialises each synth on
 * first use and exposes reactive playback state.
 */
export function createTonejsAdapter(): ToneEngine {
  const toneMode = ref<ToneMode>('keyboard')
  const isPlaying = ref(false)

  let toneStarted = false
  let warmUpPromise: Promise<void> | null = null
  let stopTimer: ReturnType<typeof setTimeout> | null = null
  let bellSynth: ToneType.PolySynth | null = null
  let keyboardSynth: ToneType.PolySynth | null = null
  let bassSynth: ToneType.MonoSynth | null = null
  let squareSynth: ToneType.PolySynth | null = null
  let tuningSynth: ToneType.PolySynth | null = null
  let tuningSynth2: ToneType.PolySynth | null = null
  let organSynth: ToneType.PolySynth | null = null
  let fluteSynth: ToneType.PolySynth | null = null
  /* Dedicated metronome voice — independent of the selected tone mode so the
   * beat sounds the same whatever instrument is chosen, and above the pitch
   * detector's range. See getTickSynth. */
  let tickSynth: ToneType.Synth | null = null
  /* Harmony voice pool — one standalone monophonic synth per melodic line,
   * routed through a shared compressor. Built on demand by setHarmonyVoiceCount()
   * and disposed by cancelScheduled(). Keeps polyphony bounded to the number of
   * parts when several lines play together (Grace Kelly harmony). */
  let harmonyVoices: Array<
    ToneType.Synth | ToneType.FMSynth | ToneType.MonoSynth
  > = []
  let harmonyCompressor: ToneType.Compressor | null = null
  /*
   * Tracks the synth that played the most recent manual note (via playTone).
   * stopCurrent() releases it before the next manual note triggers, so quick
   * successive clicks cut the previous note instead of stacking polyphonically.
   * Scheduled sequence notes (playToneAt) deliberately do not assign this.
   */
  let lastTriggeredSynth: ToneType.PolySynth | ToneType.MonoSynth | null = null
  /* Latest audio-clock time at which a scheduled sequence note is still
   * audible. Used by cancelScheduled() to decide whether the synths need
   * to be disposed (the only reliable way to silence queued future
   * triggerAttackRelease calls in Tone.js). */
  let scheduledUntilS = 0

  /*
   * Best-effort recovery when the tab returns to foreground on iOS/Safari.
   * resume() may reject outside a user gesture — the catch swallows that and
   * the existing reactive guards still recover on the next button tap.
   */
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && toneModule) {
        toneModule
          .getContext()
          .resume()
          .catch(() => {})
      }
    })
  }

  /** Returns a compressor routed to the destination for a sustained polyphonic bus. */
  function createSustainBusCompressor(): ToneType.Compressor {
    return new toneModule!.Compressor(SUSTAIN_BUS_COMPRESSOR).toDestination()
  }

  /* Each sustained synth's own bus compressor, so cancelScheduled() can dispose
   * it with the synth. Without this every rebuilt synth left its compressor
   * connected to the destination. */
  const sustainBusBySynth = new WeakMap<object, ToneType.Compressor>()

  /** Routes a sustained polyphonic synth through a fresh bus compressor. */
  function connectToSustainBus(synth: ToneType.PolySynth): void {
    const bus = createSustainBusCompressor()
    synth.connect(bus)
    sustainBusBySynth.set(synth, bus)
  }

  /** Returns a square-wave polyphonic synth (lazy init). */
  function getSquareSynth(): ToneType.PolySynth {
    if (!squareSynth) {
      squareSynth = new toneModule!.PolySynth(toneModule!.Synth, SQUARE_OPTIONS)
      squareSynth.toDestination()
    }

    return squareSynth
  }

  /** Returns an FM-synthesis bell polyphonic synth (lazy init). */
  function getBellSynth(): ToneType.PolySynth {
    if (!bellSynth) {
      bellSynth = new toneModule!.PolySynth(toneModule!.FMSynth, BELL_OPTIONS)
      bellSynth.toDestination()
    }

    return bellSynth
  }

  /** Returns an FM electric-piano polyphonic synth (lazy init). Hz-accurate across C2–C7. */
  function getKeyboardSynth(): ToneType.PolySynth {
    if (!keyboardSynth) {
      keyboardSynth = new toneModule!.PolySynth(
        toneModule!.FMSynth,
        KEYBOARD_OPTIONS,
      )
      keyboardSynth.toDestination()
    }

    return keyboardSynth
  }

  /** Returns a mono bass synth with a lowpass filter (lazy init). */
  function getBassSynth(): ToneType.MonoSynth {
    if (!bassSynth) {
      bassSynth = new toneModule!.MonoSynth(BASS_OPTIONS)
      bassSynth.toDestination()
    }

    return bassSynth
  }

  /** Returns a pure-sine tuning-fork polyphonic synth (lazy init). */
  function getTuningSynth(): ToneType.PolySynth {
    if (!tuningSynth) {
      tuningSynth = new toneModule!.PolySynth(toneModule!.Synth, TUNING_OPTIONS)
      connectToSustainBus(tuningSynth)
    }

    return tuningSynth
  }

  /** Variant of the tuning-fork synth tuned louder for mobile speakers. */
  function getTuningSynth2(): ToneType.PolySynth {
    if (!tuningSynth2) {
      tuningSynth2 = new toneModule!.PolySynth(
        toneModule!.Synth,
        TUNING2_OPTIONS,
      )
      connectToSustainBus(tuningSynth2)
    }

    return tuningSynth2
  }

  /** Returns a sustained additive organ polyphonic synth (lazy init). */
  function getOrganSynth(): ToneType.PolySynth {
    if (!organSynth) {
      organSynth = new toneModule!.PolySynth(toneModule!.Synth, ORGAN_OPTIONS)
      connectToSustainBus(organSynth)
    }

    return organSynth
  }

  /** Returns a soft triangle flute polyphonic synth (lazy init). */
  function getFluteSynth(): ToneType.PolySynth {
    if (!fluteSynth) {
      fluteSynth = new toneModule!.PolySynth(toneModule!.Synth, FLUTE_OPTIONS)
      connectToSustainBus(fluteSynth)
    }

    return fluteSynth
  }

  /* Standalone monophonic voice matching a tone mode — same voice class and
   * options as the shared PolySynth above, but a single voice so each scheduled
   * note retriggers (and truncates) the previous note's tail. Used by the
   * harmony pool to keep total polyphony bounded to one voice per melodic line. */
  function createMonoVoice(
    mode: ToneMode,
  ): ToneType.Synth | ToneType.FMSynth | ToneType.MonoSynth {
    if (mode === 'bell') return new toneModule!.FMSynth(BELL_OPTIONS)
    if (mode === 'keyboard') return new toneModule!.FMSynth(KEYBOARD_OPTIONS)
    if (mode === 'bass') return new toneModule!.MonoSynth(BASS_OPTIONS)
    if (mode === 'tuning') return new toneModule!.Synth(TUNING_OPTIONS)
    if (mode === 'tuning2') return new toneModule!.Synth(TUNING2_OPTIONS)
    if (mode === 'organ') return new toneModule!.Synth(ORGAN_OPTIONS)
    if (mode === 'flute') return new toneModule!.Synth(FLUTE_OPTIONS)

    return new toneModule!.Synth(SQUARE_OPTIONS)
  }

  /** Starts the Tone.js audio context (requires user gesture) and preloads the active synth. */
  async function warmUp(): Promise<void> {
    const tone = await requireTone()

    /*
     * iOS/Safari and Android Chrome suspend the AudioContext when backgrounded.
     * iOS Safari additionally uses an 'interrupted' state (WebKit-only, beyond
     * the spec) after phone calls, Siri, or audio route changes. Treat anything
     * other than 'running' as needing a fresh Tone.start() on the next gesture.
     */
    if (tone.getContext().state !== 'running') {
      warmUpPromise = null
    }

    if (warmUpPromise) return warmUpPromise

    warmUpPromise = (async () => {
      await tone.start()
      toneStarted = true
      attachStateChangeListener()
    })()

    return warmUpPromise
  }

  let stateChangeAttached = false

  /*
   * Invalidate the cached warmUpPromise the moment the context leaves 'running'
   * so the next user-gesture-triggered warmUp() actually re-resumes, instead of
   * relying on the state happening to be checked at entry time.
   */
  function attachStateChangeListener() {
    if (stateChangeAttached || !toneModule) return

    const ctx = toneModule.getContext()
    ctx.on('statechange', () => {
      if (toneModule && toneModule.getContext().state !== 'running') {
        warmUpPromise = null
      }
    })
    stateChangeAttached = true
  }

  /** Cancels the auto-stop timer, releases any sustaining manual note, and marks playback as idle. */
  function stopCurrent() {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }
    /*
     * Cut the previous manual note before the next one triggers. PolySynth
     * uses releaseAll(); MonoSynth only exposes triggerRelease(). Wrapped in
     * try/catch because release on an already-idle synth can throw on some
     * Tone.js builds and is harmless to ignore.
     */
    if (lastTriggeredSynth) {
      try {
        if ('releaseAll' in lastTriggeredSynth) {
          lastTriggeredSynth.releaseAll()
        } else {
          lastTriggeredSynth.triggerRelease()
        }
      } catch {
        /* noop */
      }
      lastTriggeredSynth = null
    }
    isPlaying.value = false
  }

  /** Plays a single note at the given frequency using the currently selected tone mode. */
  async function playTone(
    frequencyHz: number,
    durationS = TONE_PLAY_DURATION_S,
  ): Promise<void> {
    const tone = await requireTone()
    const t0 = performance.now()
    stopCurrent()

    const noteName = frequencyToNoteName(frequencyHz)
    if (!noteName) return

    if (!toneStarted || tone.getContext().state !== 'running') {
      const tStart = performance.now()
      await tone.start()
      toneStarted = true
      debugLog(
        `[TonePlayer] Tone.start(): ${(performance.now() - tStart).toFixed(1)}ms`,
      )
    }

    isPlaying.value = true

    triggerSynthForCurrentMode(noteName, durationS)
    debugLog(
      `[TonePlayer] ${toneMode.value} triggerAttackRelease(${noteName}): ${(performance.now() - t0).toFixed(1)}ms total`,
    )

    // Convert duration from seconds to milliseconds for setTimeout
    stopTimer = setTimeout(() => {
      isPlaying.value = false
      stopTimer = null
    }, durationS * 1000)
  }

  /** Returns the current synth based on the active tone mode. */
  function triggerSynthForCurrentMode(
    noteName: string,
    durationS: number,
    whenS?: number,
  ) {
    let synth: ToneType.PolySynth | ToneType.MonoSynth
    if (toneMode.value === 'bell') {
      synth = getBellSynth()
    } else if (toneMode.value === 'keyboard') {
      synth = getKeyboardSynth()
    } else if (toneMode.value === 'bass') {
      synth = getBassSynth()
    } else if (toneMode.value === 'tuning') {
      synth = getTuningSynth()
    } else if (toneMode.value === 'tuning2') {
      synth = getTuningSynth2()
    } else if (toneMode.value === 'organ') {
      synth = getOrganSynth()
    } else if (toneMode.value === 'flute') {
      synth = getFluteSynth()
    } else {
      synth = getSquareSynth()
    }

    synth.triggerAttackRelease(noteName, durationS, whenS)

    /*
     * Only track the synth for manual playback (whenS undefined). Scheduled
     * sequence notes via playToneAt must not register here, otherwise the
     * next manual click would prematurely cut a sequence in progress.
     */
    if (whenS === undefined) lastTriggeredSynth = synth
  }

  /** Schedules a tone at a precise audio-clock time. Caller must have awaited warmUp(). */
  function playToneAt(
    frequencyHz: number,
    durationS: number,
    whenS: number,
  ): void {
    if (!toneModule) return

    const noteName = frequencyToNoteName(frequencyHz)
    if (!noteName) return

    triggerSynthForCurrentMode(noteName, durationS, whenS)

    /* Track the furthest-out scheduled note end so cancelScheduled() can tell
     * whether queued audio still needs to be silenced. */
    const endS = whenS + durationS
    if (endS > scheduledUntilS) scheduledUntilS = endS
  }

  /** Returns the dedicated metronome tick synth (lazy init). */
  function getTickSynth(): ToneType.Synth {
    if (!tickSynth) {
      /*
       * Built to be heard by the singer and not by the pitch detector, since
       * it sounds while a mic may be listening (Sing the Keys). It sits at C8
       * (4186 Hz), well above the detector's ceiling (MAX_FREQUENCY, 1500 Hz,
       * in usePitchDetection), so a listener can low-pass it out of the mic
       * (the detector's `lowPassHz`) without touching the voice.
       *
       * A deep sound cannot do that: speakers only reproduce its upper part,
       * around 100–260 Hz, which is where people sing. A sine with a soft
       * 2 ms attack keeps the spectrum narrow, so nothing spills down into the
       * voice band the way a click's edge would.
       */
      tickSynth = new toneModule!.Synth({
        oscillator: { type: 'sine' },
        /* Percussive: gone within 15 ms, no sustain. */
        envelope: { attack: 0.002, decay: 0.015, sustain: 0, release: 0.005 },
        volume: -18, // dB — the ear is at its keenest around 4 kHz
      }).toDestination()
    }

    return tickSynth
  }

  /** Schedules a short, high metronome tick at a precise audio-clock time. */
  function playTickAt(whenS: number): void {
    if (!toneModule) return

    const durationS = 0.015 // 15 ms — matches the envelope decay
    getTickSynth().triggerAttackRelease('C8', durationS, whenS)

    const endS = whenS + durationS
    if (endS > scheduledUntilS) scheduledUntilS = endS
  }

  /*
   * Fades synths to silence, then disposes them along with `followers`, the
   * nodes only they feed (their bus compressors). Dropping a sounding voice
   * straight to zero is a step in the waveform, heard as a click — loudest on
   * organ, which holds full level until cut. The fade starts on the raw clock
   * (immediate), not now(): now() is 100 ms ahead, so the fade would begin
   * after the dispose had already cut the voice. Callers drop their references
   * at once, so new playback builds fresh synths and never meets fading ones.
   */
  function fadeOutAndDispose(
    synths: FadeableSynth[],
    followers: ToneType.ToneAudioNode[] = [],
  ): void {
    if (!toneModule || synths.length + followers.length === 0) return

    const now = toneModule.immediate()
    for (const synth of synths) {
      try {
        synth.volume.cancelScheduledValues(now)
        synth.volume.linearRampTo(-Infinity, CANCEL_FADE_S, now)
      } catch {
        /* noop — the synth is disposed below either way */
      }
    }

    setTimeout(() => {
      for (const node of [...synths, ...followers]) {
        try {
          node.dispose()
        } catch {
          /* noop — disposing an already-disposed node is harmless */
        }
      }
    }, CANCEL_DISPOSE_DELAY_MS)
  }

  /** Fades out and disposes every harmony voice and the shared compressor, resetting the pool. */
  function disposeHarmonyVoices(): void {
    fadeOutAndDispose(
      harmonyVoices,
      harmonyCompressor ? [harmonyCompressor] : [],
    )
    harmonyVoices = []
    harmonyCompressor = null
  }

  /** (Re)builds a pool of `count` monophonic voices for the current tone mode. */
  function setHarmonyVoiceCount(count: number): void {
    if (!toneModule) return

    disposeHarmonyVoices()

    harmonyCompressor = createSustainBusCompressor()

    for (let index = 0; index < count; index++) {
      const voice = createMonoVoice(toneMode.value)
      voice.connect(harmonyCompressor)
      harmonyVoices.push(voice)
    }
  }

  /** Schedules a note on harmony voice `voiceIndex` at a precise audio-clock time. */
  function playHarmonyVoiceAt(
    voiceIndex: number,
    frequencyHz: number,
    durationS: number,
    whenS: number,
  ): void {
    const voice = harmonyVoices[voiceIndex]
    if (!voice) return

    const noteName = frequencyToNoteName(frequencyHz)
    if (!noteName) return

    voice.triggerAttackRelease(noteName, durationS, whenS)

    /* Track the furthest-out scheduled note end so cancelScheduled() can tell
     * whether queued audio still needs to be silenced. */
    const endS = whenS + durationS
    if (endS > scheduledUntilS) scheduledUntilS = endS
  }

  /** Returns the current Tone.js audio-clock time in seconds. */
  function getNow(): number {
    return toneModule ? toneModule.now() : 0
  }

  /** Returns the raw audio-clock time in seconds, skipping Tone's 100 ms look-ahead. */
  function getImmediate(): number {
    return toneModule ? toneModule.immediate() : 0
  }

  /** Returns the seconds between getImmediate() and the sound leaving the speaker. */
  function getOutputLatency(): number {
    if (!toneModule) return 0

    const rawContext = toneModule.getContext().rawContext
    /* standardized-audio-context forwards baseLatency but not outputLatency, so
     * read that from the native context it wraps. A private field: if it is
     * ever renamed this falls back to baseLatency alone. */
    const { _nativeAudioContext: wrappedContext } = rawContext as {
      _nativeAudioContext?: { outputLatency?: number }
    }
    const nativeContext: { outputLatency?: number } =
      'outputLatency' in rawContext ? rawContext : (wrappedContext ?? {})
    const baseLatency = 'baseLatency' in rawContext ? rawContext.baseLatency : 0

    return (baseLatency || 0) + (nativeContext.outputLatency || 0)
  }

  /** Schedules a callback to fire at `whenS` (audio-clock seconds) inside Tone's draw loop. */
  function scheduleDraw(callback: () => void, whenS: number): void {
    if (!toneModule) return

    toneModule.getDraw().schedule(callback, whenS)
  }

  /** Cancels scheduled draw callbacks at or after `afterS` (audio-clock seconds)
   * and releases any in-flight or queued synth notes so a stopped sequence
   * goes silent immediately rather than continuing to play queued tones. */
  function cancelScheduled(afterS = 0): void {
    if (!toneModule) return

    toneModule.getDraw().cancel(afterS)

    /* Always tear down the harmony pool — it is cheap, and the early return
     * below would otherwise leak its voices on unmount after a natural finish. */
    disposeHarmonyVoices()

    /* No queued audio still pending — nothing to silence. */
    if (toneModule.now() >= scheduledUntilS) return

    scheduledUntilS = 0

    /*
     * Dispose every initialized synth so any in-flight or queued
     * triggerAttackRelease events are silenced immediately. releaseAll() only
     * releases sustaining voices — scheduled-future attacks still fire — so
     * we drop the synths entirely and let getXxxSynth() lazily recreate them
     * on the next playback. They fade out first, so the stop does not click.
     */
    const synths = [
      bellSynth,
      keyboardSynth,
      squareSynth,
      tuningSynth,
      tuningSynth2,
      bassSynth,
      organSynth,
      fluteSynth,
      tickSynth,
    ].filter((synth) => synth !== null)
    fadeOutAndDispose(
      synths,
      synths.flatMap((synth) => sustainBusBySynth.get(synth) ?? []),
    )
    bellSynth = null
    keyboardSynth = null
    squareSynth = null
    tuningSynth = null
    tuningSynth2 = null
    bassSynth = null
    organSynth = null
    fluteSynth = null
    tickSynth = null
    lastTriggeredSynth = null
    isPlaying.value = false
  }

  /* Plays a Bell tone at the given frequency without changing the current toneMode.
   * Used for UI feedback (e.g. tuner lock-on) that must always sound like a bell
   * regardless of what tone mode the user has selected. */
  async function playBellFeedback(
    frequencyHz: number,
    durationS: number,
    volumeDb?: number,
  ): Promise<void> {
    const tone = await requireTone()
    if (frequencyHz <= 0 || !isFinite(frequencyHz)) return

    if (!toneStarted || tone.getContext().state !== 'running') {
      await tone.start()
      toneStarted = true
    }

    const synth = getBellSynth()
    const previousVolumeDb = synth.volume.value
    if (volumeDb !== undefined) synth.volume.value = volumeDb

    /* Raw Hz, not a snapped note name: the tuner's bell must ring at the
     * reference pitch the user tuned to, which may sit off the 440 grid. */
    synth.triggerAttackRelease(frequencyHz, durationS)

    if (volumeDb !== undefined) synth.volume.value = previousVolumeDb
  }

  function setToneMode(mode: ToneMode): void {
    toneMode.value = mode
  }

  return {
    toneMode: readonly(toneMode),
    isPlaying: readonly(isPlaying),
    warmUp,
    playTone,
    playToneAt,
    playTickAt,
    playBellFeedback,
    setToneMode,
    getNow,
    getImmediate,
    getOutputLatency,
    scheduleDraw,
    cancelScheduled,
    setHarmonyVoiceCount,
    playHarmonyVoiceAt,
  }
}

export const defaultToneEngine: ToneEngine = createTonejsAdapter()
