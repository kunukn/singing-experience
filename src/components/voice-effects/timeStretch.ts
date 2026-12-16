import {
  ALIGN_SECONDS,
  createHannWindow,
  divideByWindowWeight,
  findBestOffset,
  GRAIN_SECONDS,
} from './wsola'

function sampleAt(samples: Float32Array, index: number): number {
  return index >= 0 && index < samples.length ? samples[index] : 0
}

/*
 * Plays the take `speed` times as fast (0.5 for half speed) and keeps every
 * pitch as sung.
 *
 * Short overlapping grains are laid down at the same pace as always, but
 * taken from the take `speed` times as far apart: slower repeats a little of
 * each, faster skips a little. Each grain plays at the speed sung, so its
 * pitch stays. Grains taken from exactly the paced moment would meet out of
 * phase and blur the pitch, so each one slides up to one voice period to
 * start where it best continues the grain before (see wsola.ts).
 */
export function stretchTime(
  samples: Float32Array,
  sampleRate: number,
  speed: number,
): Float32Array {
  const outputLength = Math.round(samples.length / speed)
  const grainLength = Math.round(GRAIN_SECONDS * sampleRate)
  const hop = Math.round(grainLength / 2)
  const alignRange = Math.round(ALIGN_SECONDS * sampleRate)
  const window = createHannWindow(grainLength)
  const output = new Float32Array(outputLength)
  const weight = new Float32Array(outputLength)

  /* How well a grain starting at `start` matches the sound the grain before
   * leads into, from `leadsInto` on, over the half where they overlap */
  function similarity(start: number, leadsInto: number, stride: number) {
    let sum = 0
    for (let i = 0; i < hop; i += stride) {
      sum += sampleAt(samples, start + i) * sampleAt(samples, leadsInto + i)
    }

    return sum
  }

  let previousStart: number | null = null

  for (let outputStart = 0; outputStart < outputLength; outputStart += hop) {
    /* Where the grain sits if it keeps to the new pace */
    const pacedStart = Math.round(outputStart * speed)
    let start = pacedStart

    if (previousStart !== null) {
      /* Where the grain before goes on, as sung */
      const leadsInto = previousStart + hop
      start =
        pacedStart +
        findBestOffset(
          (offset, stride) =>
            similarity(pacedStart + offset, leadsInto, stride),
          alignRange,
        )
    }
    previousStart = start

    for (let i = 0; i < grainLength; i++) {
      const outputIndex = outputStart + i
      if (outputIndex >= outputLength) break

      output[outputIndex] += sampleAt(samples, start + i) * window[i]
      weight[outputIndex] += window[i]
    }
  }

  return divideByWindowWeight(output, weight)
}
