import { describe, expect, it } from 'vitest'
import { noteToFrequency } from '@/utils/noteUtils'
import {
  createSeriesVoiceTracker,
  hasVoiceOctaveBelow,
  measureSeriesDrift,
  type SeriesDrift,
} from './partialDrift'

/* Production settings for the Voices tab */
const SAMPLE_RATE = 48000
const FFT_SIZE = 4096
const NOISE_FLOOR_DB = -110

const C3 = noteToFrequency('C', 3)
const C4 = noteToFrequency('C', 4)
const C5 = noteToFrequency('C', 5)
const G4 = noteToFrequency('G', 4)

const centsAbove = (hz: number, cents: number) => hz * 2 ** (cents / 1200)
const centsBetween = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b))

/* A voice's partials: every multiple of f0 up to 3 kHz, falling ~6 dB an
 * octave like a sung vowel's source. */
function voice(f0: number): { hz: number; db: number }[] {
  const partials = []
  for (let k = 1; k * f0 < 3000; k++) {
    partials.push({ hz: k * f0, db: -20 - 6 * Math.log2(k) })
  }
  return partials
}

/* Partials rendered as an analyser's dB spectrum, each spread into a
 * main lobe a few bins wide, as in toneDetection.test.ts. Two partials a few
 * cents apart merge into one peak between them, as they do in a duet. */
function spectrumOf(partials: { hz: number; db: number }[]): Float32Array {
  const binWidth = SAMPLE_RATE / FFT_SIZE
  const linear = new Float64Array(FFT_SIZE / 2).fill(
    10 ** (NOISE_FLOOR_DB / 20),
  )
  for (const { hz, db } of partials) {
    const centre = hz / binWidth
    for (
      let bin = Math.floor(centre - 6);
      bin <= Math.ceil(centre + 6);
      bin++
    ) {
      const distance = (bin - centre) / 1.1
      linear[bin] += 10 ** (db / 20) * Math.exp(-(distance * distance))
    }
  }
  return Float32Array.from(linear, (amplitude) => 20 * Math.log10(amplitude))
}

function drifts(partials: { hz: number; db: number }[]): SeriesDrift[] {
  return measureSeriesDrift(
    spectrumOf(partials),
    SAMPLE_RATE,
    FFT_SIZE,
    C3,
    NOISE_FLOOR_DB,
  )
}

const driftAt = (all: SeriesDrift[], multiple: number) =>
  all.find((d) => d.multiple === multiple)!.driftCents

describe('hasVoiceOctaveBelow', () => {
  const below = (partials: { hz: number; db: number }[], pitchHz: number) =>
    hasVoiceOctaveBelow(
      spectrumOf(partials),
      SAMPLE_RATE,
      FFT_SIZE,
      pitchHz,
      NOISE_FLOOR_DB,
    )
  const F3 = noteToFrequency('F', 3)

  it('finds C3 under a low lane that reads C4 in C3 + C4', () => {
    expect(below([...voice(C3), ...voice(centsAbove(C4, 15))], C4)).toBe(true)
  })

  /* A man's straight tone often has a weak fundamental: the low band then
   * holds mostly C4, from both voices */
  it('finds it with the fundamental missing', () => {
    const lowVoice = voice(C3).slice(1)

    expect(below([...lowVoice, ...voice(centsAbove(C4, 15))], C4)).toBe(true)
  })

  it('finds nothing under a solo C4', () => {
    expect(below(voice(C4), C4)).toBe(false)
  })

  it('finds nothing under the lower voice of C4 + C5', () => {
    expect(below([...voice(C4), ...voice(centsAbove(C5, 15))], C4)).toBe(false)
  })

  /* C4 is 3 × F2: a fifth above fills a third of the slots under F3 */
  it('finds nothing under the lower voice of a fifth, F3 + C4', () => {
    expect(below([...voice(F3), ...voice(C4)], F3)).toBe(false)
  })

  it('finds nothing under the lower voice of C4 + G4', () => {
    expect(below([...voice(C4), ...voice(G4)], C4)).toBe(false)
  })
})

describe('measureSeriesDrift', () => {
  it('finds no drift in one voice', () => {
    for (const drift of drifts(voice(C3))) {
      expect(Math.abs(drift.driftCents)).toBeLessThan(0.5)
    }
  })

  it('finds an octave voice that is a little out of tune', () => {
    /* No two singers match exactly: 15¢ sharp is a close, good octave */
    const all = drifts([...voice(C3), ...voice(centsAbove(C4, 15))])
    const octave = all.find((d) => d.multiple === 2)!

    expect(octave.driftCents).toBeGreaterThan(4)
    expect(driftAt(all, 2)).toBeGreaterThan(driftAt(all, 3))
    expect(centsBetween(octave.frequency, C4)).toBeLessThan(20)
  })

  it('tells a twelfth from an octave', () => {
    const all = drifts([...voice(C3), ...voice(centsAbove(G4, 15))])

    expect(driftAt(all, 3)).toBeGreaterThan(4)
    expect(driftAt(all, 3)).toBeGreaterThan(driftAt(all, 2))
  })

  /* Every 4th partial is also an even one, so a double octave must not read
   * as an octave, nor an octave as a double octave. Measured live: C3 + C5
   * showed C3 + C4, and C4 + C5 found a voice at C6. */
  it('tells a double octave from an octave', () => {
    const doubleOctave = drifts([...voice(C3), ...voice(centsAbove(C5, 15))])
    const octave = drifts([...voice(C3), ...voice(centsAbove(C4, 15))])

    expect(driftAt(doubleOctave, 4)).toBeGreaterThan(4)
    expect(driftAt(doubleOctave, 2)).toBeLessThan(2)
    expect(driftAt(octave, 2)).toBeGreaterThan(driftAt(octave, 4))
  })

  /* A C5 has one 2·odd partial below 3 kHz (its 2nd). Unmeasurable, the
   * Voices tab fell back to its band split, and a solo C5 showed C5 + C6 */
  it('still measures the octave of a high voice', () => {
    const all = measureSeriesDrift(
      spectrumOf(voice(C5)),
      SAMPLE_RATE,
      FFT_SIZE,
      C5,
      NOISE_FLOOR_DB,
    )

    expect(Math.abs(driftAt(all, 2))).toBeLessThan(0.5)
  })
})

describe('createSeriesVoiceTracker', () => {
  const FRAME_MS = 1000 / 60
  const octave = (cents: number): SeriesDrift[] => [
    { multiple: 2, driftCents: cents, frequency: C4 },
    { multiple: 3, driftCents: 0, frequency: 1.5 * C4 },
    { multiple: 4, driftCents: 0, frequency: 2 * C4 },
  ]

  /* Frames of the same drift; returns the last frame's reading */
  function run(
    tracker: ReturnType<typeof createSeriesVoiceTracker>,
    frames: SeriesDrift[],
    fromMs: number,
    durationMs: number,
  ) {
    let reading: number | null = null
    for (let t = fromMs; t < fromMs + durationMs; t += FRAME_MS) {
      reading = tracker.update(C3, frames, t)
    }
    return reading
  }

  it('ignores a single drifting frame', () => {
    /* One frame where the two vibratos part is not yet a voice: a solo's
     * stray frame must not flash a second card */
    const tracker = createSeriesVoiceTracker()
    run(tracker, octave(0), 0, 500)

    expect(tracker.update(C3, octave(30), 500)).toBeNull()
  })

  /* Measured through a room: a solo straight-tone C3 read 16.7¢ and 14.4¢
   * in single frames among frames near 0, and showed a phantom C5 */
  it('ignores scattered spikes in a solo', () => {
    const tracker = createSeriesVoiceTracker()
    let reading: number | null = null
    for (let frame = 0; frame < 60; frame++) {
      const isSpike = frame % 3 === 0
      reading = tracker.update(
        C3,
        [
          { multiple: 2, driftCents: 0, frequency: C4 },
          { multiple: 3, driftCents: 0, frequency: 1.5 * C4 },
          { multiple: 4, driftCents: isSpike ? 16 : 0, frequency: C5 },
        ],
        frame * FRAME_MS,
      )
      expect(reading).toBeNull()
    }
  })

  it('reports a voice whose drift holds, and drops it when the drift goes', () => {
    const tracker = createSeriesVoiceTracker()

    expect(run(tracker, octave(10), 0, 600)).toBe(C4)
    expect(run(tracker, octave(0), 600, 1000)).toBeNull()
  })

  /* An octave voice drifts the 4th partials too, often more than the 2·odd
   * ones when a low voice has few partials. A double octave can't drift the
   * 2·odd ones, so a drifting octave wins. Measured live: C4 + C5 read C6. */
  it('prefers the octave when the double octave drifts as well', () => {
    const tracker = createSeriesVoiceTracker()
    const both: SeriesDrift[] = [
      { multiple: 2, driftCents: 8, frequency: C4 },
      { multiple: 3, driftCents: 0, frequency: 1.5 * C4 },
      { multiple: 4, driftCents: 15, frequency: 2 * C4 },
    ]

    expect(run(tracker, both, 0, 600)).toBe(C4)
  })

  it('reports a double octave when only the 4th partials drift', () => {
    const tracker = createSeriesVoiceTracker()
    const doubleOctave: SeriesDrift[] = [
      { multiple: 2, driftCents: 0, frequency: C4 },
      { multiple: 3, driftCents: 0, frequency: 1.5 * C4 },
      { multiple: 4, driftCents: 12, frequency: C5 },
    ]

    expect(run(tracker, doubleOctave, 0, 600)).toBe(C5)
  })
})
