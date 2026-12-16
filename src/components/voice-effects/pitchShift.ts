import {
  ALIGN_SECONDS,
  createHannWindow,
  divideByWindowWeight,
  findBestOffset,
  GRAIN_SECONDS,
  readBetween,
} from './wsola'

/* Semitones to shift by over time: `semitones[j]` holds from `j * hopMs`
 * into the samples. Lets Voice move only the moments the retune takes back
 * down (see planCartoonShift). */
export type SemitoneCurve = { hopMs: number; semitones: Float32Array }

/*
 * Moves every pitch by `shift` semitones, or by a curve of them over time,
 * and keeps the timing, the cartoon way.
 *
 * Short overlapping grains are each played faster (up) or slower (down) than
 * sung, from about the same moment in the take. The vowel colour moves with
 * the pitch, which is what makes a chipmunk or a monster rather than another
 * singer. Grains taken from exactly the same moment would meet out of phase
 * and blur the pitch, so each one slides up to one voice period to start
 * where it best continues the grain before (see wsola.ts). On a curve each grain takes the shift at its middle, and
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
      start =
        centredStart +
        findBestOffset(
          (offset, stride) =>
            similarity(centredStart + offset, ratio, leadsInto, stride),
          alignRange,
        )
    }
    previous = { start, ratio }

    for (let i = 0; i < grainLength; i++) {
      const outputIndex = outputStart + i
      if (outputIndex >= samples.length) break

      output[outputIndex] += readBetween(samples, start + i * ratio) * window[i]
      weight[outputIndex] += window[i]
    }
  }

  return divideByWindowWeight(output, weight)
}
