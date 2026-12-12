import { MAX_TONES } from './toneDetection'

/*
 * The Tone Detector's two tabs run the same spectrum detector, tuned for
 * different sources. What separates them is not voice vs instrument as such but
 * what each needs from the FFT: response time against frequency resolution.
 */
export const TONE_DETECTOR_TABS = ['voices', 'instruments'] as const
export type ToneDetectorTab = (typeof TONE_DETECTOR_TABS)[number]
export const DEFAULT_TONE_DETECTOR_TAB: ToneDetectorTab = 'voices'

export type ToneDetectorProfile = {
  fftSize: number
  maxTones: number
  /* ms a tone must be gone before its card is dropped — see
   * useMultiToneDetection */
  releaseMs: number
  /* Look for a second voice the spectrum hears as one note, an octave or a
   * twelfth above: from the drift of the shared partials (partialDrift.ts)
   * and, for pure tones, the Two singers band split — see mergeDuetTones */
  bandSplit: boolean
}

export const TONE_DETECTOR_PROFILES: Record<
  ToneDetectorTab,
  ToneDetectorProfile
> = {
  /*
   * A duet. 4096 points is ~85 ms at 48 kHz: a voice moves, and vibrato swings
   * ~5.5 times a second, so a longer window would smear each note across the
   * bins it sweeps. Two tones at most, so a singer's strong overtone or a room
   * resonance can never add a third card.
   */
  voices: { fftSize: 4096, maxTones: 2, releaseMs: 120, bandSplit: true },
  /*
   * Chords, piano first. 8192 points is ~170 ms, too slow for a moving voice
   * but fine for a held chord, and its 5.9 Hz bins resolve twice as low: whole
   * tones from ~G2 and semitones from ~G3, so C2+E2+G2 and C3+D3 separate.
   * The longer release rides out the beating between a piano's unison strings,
   * which dips a decaying note under the threshold for a frame or two.
   */
  instruments: {
    fftSize: 8192,
    maxTones: MAX_TONES,
    releaseMs: 250,
    bandSplit: false,
  },
}
