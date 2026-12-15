/* About 40 ms: holds a few periods of a low voice, and is short enough that
 * the overlapping grains don't sound like an echo. */
const GRAIN_SECONDS = 0.04
/* How far a grain may slide from its moment in the take to line up with the
 * one before: 12.5 ms is one period of 80 Hz, the lowest sung note. */
const ALIGN_SECONDS = 0.0125
/* The alignment search first tries every 8th offset comparing every 8th
 * sample, then every offset near the best one. A voice has little above
 * 3 kHz worth matching, so this finds the same best match at about a tenth
 * of the work of trying every offset in full. */
const COARSE_STRIDE = 8
const FINE_COMPARE_STRIDE = 2
/* Below this the windows barely touch a sample (the very first and last few):
 * leave it silent instead of dividing by almost nothing. */
const MIN_WINDOW_WEIGHT = 1e-3

function readBetween(samples: Float32Array, position: number): number {
  const index = Math.floor(position)
  if (index < 0 || index + 1 >= samples.length) return 0

  const fraction = position - index

  return samples[index] * (1 - fraction) + samples[index + 1] * fraction
}

/* Semitones to shift by over time: `semitones[j]` holds from `j * hopMs`
 * into the samples. Lets Voice move only the moments the retune takes back
 * down (see planCartoonShift). */
export type SemitoneCurve = { hopMs: number; semitones: Float32Array }

/* Periodic Hann: at half-grain hops neighbouring windows add up to exactly 1. */
function createHannWindow(length: number): Float32Array {
  return Float32Array.from(
    { length },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length),
  )
}

/*
 * Moves every pitch by `shift` semitones, or by a curve of them over time,
 * and keeps the timing, the cartoon way.
 *
 * Short overlapping grains are each played faster (up) or slower (down) than
 * sung, from about the same moment in the take. The vowel colour moves with
 * the pitch, which is what makes a chipmunk or a monster rather than another
 * singer. Grains taken from exactly the same moment would meet out of phase
 * and blur the pitch, so each one slides up to one voice period to start
 * where it best continues the grain before (WSOLA, "waveform similarity
 * overlap-add"). On a curve each grain takes the shift at its middle, and
 * the overlapping grains cross-fade from one shift to the next.
 */
export function shiftPitch(
  samples: Float32Array,
  sampleRate: number,
  shift: number | SemitoneCurve,
): Float32Array {
  const ratioAt = (sample: number) => {
    if (typeof shift === 'number') return 2 ** (shift / 12)

    const index = Math.round((sample / sampleRate) * (1000 / shift.hopMs))
    const clamped = Math.min(shift.semitones.length - 1, Math.max(0, index))

    return 2 ** ((shift.semitones[clamped] ?? 0) / 12)
  }
  const grainLength = Math.round(GRAIN_SECONDS * sampleRate)
  const hop = Math.round(grainLength / 2)
  const alignRange = Math.round(ALIGN_SECONDS * sampleRate)
  const window = createHannWindow(grainLength)
  const output = new Float32Array(samples.length)
  const weight = new Float32Array(samples.length)

  /* How well a grain starting at `start`, played at `ratio`, matches the
   * sound `previous` leads into, over the half where they overlap */
  function similarity(
    start: number,
    ratio: number,
    previous: { end: number; ratio: number },
    stride: number,
  ): number {
    let sum = 0
    for (let i = 0; i < hop; i += stride) {
      sum +=
        readBetween(samples, start + i * ratio) *
        readBetween(samples, previous.end + i * previous.ratio)
    }

    return sum
  }

  /* The offset from `from` to `to` (every `step`) that best continues
   * `previousEnd` */
  function bestOffset(
    centredStart: number,
    ratio: number,
    previous: { end: number; ratio: number },
    [from, to, step]: [number, number, number],
    stride: number,
  ): number {
    let best = from
    let bestSimilarity = -Infinity
    for (let offset = from; offset <= to; offset += step) {
      const score = similarity(centredStart + offset, ratio, previous, stride)
      if (score > bestSimilarity) {
        bestSimilarity = score
        best = offset
      }
    }

    return best
  }

  let previous: { start: number; ratio: number } | null = null

  for (let outputStart = 0; outputStart < samples.length; outputStart += hop) {
    const ratio = ratioAt(outputStart + grainLength / 2)
    /* Where the grain sits if its middle stays at its moment in the take */
    const centredStart =
      outputStart + grainLength / 2 - (grainLength * ratio) / 2
    let start = centredStart

    if (previous !== null) {
      /* Where the grain before goes on, at its own speed */
      const leadsInto = {
        end: previous.start + hop * previous.ratio,
        ratio: previous.ratio,
      }
      const coarse = bestOffset(
        centredStart,
        ratio,
        leadsInto,
        [-alignRange, alignRange, COARSE_STRIDE],
        COARSE_STRIDE,
      )
      const fine = bestOffset(
        centredStart,
        ratio,
        leadsInto,
        [coarse - COARSE_STRIDE, coarse + COARSE_STRIDE, 1],
        FINE_COMPARE_STRIDE,
      )
      start = centredStart + fine
    }
    previous = { start, ratio }

    for (let i = 0; i < grainLength; i++) {
      const outputIndex = outputStart + i
      if (outputIndex >= samples.length) break

      output[outputIndex] += readBetween(samples, start + i * ratio) * window[i]
      weight[outputIndex] += window[i]
    }
  }

  for (let i = 0; i < output.length; i++) {
    output[i] = weight[i] > MIN_WINDOW_WEIGHT ? output[i] / weight[i] : 0
  }

  return output
}
