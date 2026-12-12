import { describe, expect, it } from 'vitest'
import { noteToFrequency } from '@/utils/noteUtils'
import {
  createSeriesVoiceTracker,
  measureSeriesDrift,
  type SeriesDrift,
} from './partialDrift'

/* Production settings for the Voices tab */
const SAMPLE_RATE = 48000
const FFT_SIZE = 4096
const NOISE_FLOOR_DB = -110

const C3 = noteToFrequency('C', 3)
const C4 = noteToFrequency('C', 4)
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

  it('reports a voice whose drift holds, and drops it when the drift goes', () => {
    const tracker = createSeriesVoiceTracker()

    expect(run(tracker, octave(10), 0, 600)).toBe(C4)
    expect(run(tracker, octave(0), 600, 1000)).toBeNull()
  })
})
