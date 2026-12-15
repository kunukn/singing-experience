import { describe, expect, test } from 'vitest'

import { waveformPeaks } from './waveformPeaks'

const SAMPLE_RATE = 1000

function silence(length: number): number[] {
  return Array.from({ length }, () => 0)
}

function take(samples: number[]) {
  return { samples: Float32Array.from(samples), sampleRate: SAMPLE_RATE }
}

describe('waveformPeaks', () => {
  test('should draw a silent take flat', () => {
    expect(waveformPeaks(take(silence(100)), 4)).toEqual([0, 0, 0, 0])
  })

  test('should raise only the bars where the sound is', () => {
    /* Quiet first half, a burst in the third quarter */
    const samples = silence(100)
    samples[60] = 0.8

    expect(waveformPeaks(take(samples), 4)).toEqual([0, 0, 1, 0])
  })

  test('should scale to the loudest bar and count negative swings', () => {
    const samples = silence(100)
    samples[10] = 0.2
    samples[90] = -0.4

    expect(waveformPeaks(take(samples), 2)).toEqual([0.5, 1])
  })

  test('should not lose sound when the take has fewer samples than bars', () => {
    const peaks = waveformPeaks(take([0.5, 0.5]), 4)

    expect(peaks).toHaveLength(4)
    expect(Math.max(...peaks)).toBe(1)
  })
})
