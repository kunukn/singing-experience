/*
 * The parts shared by the cartoon shifter and the time-stretch, which both lay
 * short overlapping grains of the take one after another (WSOLA, "waveform
 * similarity overlap-add"): each grain slides a little to start where it best
 * continues the one before, so the grains meet in phase.
 */

/* About 40 ms: holds a few periods of a low voice, and is short enough that
 * the overlapping grains don't sound like an echo. */
export const GRAIN_SECONDS = 0.04
/* How far a grain may slide from its moment in the take to line up with the
 * one before: 12.5 ms is one period of 80 Hz, the lowest sung note. */
export const ALIGN_SECONDS = 0.0125
/* The alignment search first tries every 8th offset comparing every 8th
 * sample, then every offset near the best one. A voice has little above
 * 3 kHz worth matching, so this finds the same best match at about a tenth
 * of the work of trying every offset in full. */
const COARSE_STRIDE = 8
const FINE_COMPARE_STRIDE = 2
/* Below this the windows barely touch a sample (the very first and last few):
 * leave it silent instead of dividing by almost nothing. */
const MIN_WINDOW_WEIGHT = 1e-3

export function readBetween(samples: Float32Array, position: number): number {
  const index = Math.floor(position)
  if (index < 0 || index + 1 >= samples.length) return 0

  const fraction = position - index

  return samples[index] * (1 - fraction) + samples[index + 1] * fraction
}

/* Periodic Hann: at half-grain hops neighbouring windows add up to exactly 1. */
export function createHannWindow(length: number): Float32Array {
  return Float32Array.from(
    { length },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length),
  )
}

/*
 * The offset, up to `alignRange` samples either way, where a grain best
 * continues the one before. `similarity(offset, stride)` scores an offset,
 * comparing every `stride`th sample: higher is a better match.
 */
export function findBestOffset(
  similarity: (offset: number, stride: number) => number,
  alignRange: number,
): number {
  function bestBetween(
    [from, to, step]: [number, number, number],
    stride: number,
  ): number {
    let best = from
    let bestSimilarity = -Infinity
    for (let offset = from; offset <= to; offset += step) {
      const score = similarity(offset, stride)
      if (score > bestSimilarity) {
        bestSimilarity = score
        best = offset
      }
    }

    return best
  }

  const coarse = bestBetween(
    [-alignRange, alignRange, COARSE_STRIDE],
    COARSE_STRIDE,
  )

  return bestBetween(
    [coarse - COARSE_STRIDE, coarse + COARSE_STRIDE, 1],
    FINE_COMPARE_STRIDE,
  )
}

/* Each sample of the overlapped grains divided by the windows over it, so
 * the overlaps keep the voice's level. Changes `output` in place. */
export function divideByWindowWeight(
  output: Float32Array,
  weight: Float32Array,
): Float32Array {
  for (let i = 0; i < output.length; i++) {
    output[i] = weight[i] > MIN_WINDOW_WEIGHT ? output[i] / weight[i] : 0
  }

  return output
}
