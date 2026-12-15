import type { TakeSource } from '@/components/song-analyser/pitchTrack'

/*
 * The take's loudness in barCount equal slices, for the trim bar: each bar is
 * the slice's loudest sample, scaled so the loudest bar is 1. A silent take
 * gives all zeros.
 */
export function waveformPeaks(source: TakeSource, barCount: number): number[] {
  const { samples } = source
  const peaks = Array.from({ length: barCount }, (_, bar) => {
    const start = Math.floor((bar * samples.length) / barCount)
    const end = Math.floor(((bar + 1) * samples.length) / barCount)
    let peak = 0
    for (let i = start; i < end; i++)
      peak = Math.max(peak, Math.abs(samples[i]))

    return peak
  })
  const loudest = Math.max(...peaks)
  if (loudest === 0) return peaks

  return peaks.map((peak) => peak / loudest)
}
