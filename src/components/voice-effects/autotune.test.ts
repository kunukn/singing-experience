import { describe, expect, test } from 'vitest'

import { autotune } from './autotune'

/* Two rates, like the app: the pitch is found at one and the take retuned at
 * another, so a mix-up between the two would show. */
const TRACK_RATE = 11025
const SOURCE_RATE = 16000

function createTone(hz: number, seconds: number, sampleRate: number) {
  return {
    samples: Float32Array.from(
      { length: Math.round(seconds * sampleRate) },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / sampleRate),
    ),
    sampleRate,
  }
}

/* The loudest frequency in the middle half, scanning a DFT 1 Hz at a time */
function measureHz(samples: Float32Array, sampleRate: number) {
  const middle = samples.subarray(
    Math.floor(samples.length / 4),
    Math.floor((samples.length * 3) / 4),
  )
  let loudestHz = 0
  let loudestPower = 0
  for (let hz = 300; hz <= 600; hz++) {
    let real = 0
    let imaginary = 0
    for (let i = 0; i < middle.length; i++) {
      const phase = (2 * Math.PI * hz * i) / sampleRate
      real += middle[i] * Math.cos(phase)
      imaginary += middle[i] * Math.sin(phase)
    }
    const power = real * real + imaginary * imaginary
    if (power > loudestPower) {
      loudestPower = power
      loudestHz = hz
    }
  }

  return loudestHz
}

async function retune(hz: number, seconds = 1) {
  return autotune(
    createTone(hz, seconds, SOURCE_RATE),
    createTone(hz, seconds, TRACK_RATE),
  )
}

describe('autotune', () => {
  test.each([
    { sungHz: 452, expectedHz: 440 }, // A4 a little sharp
    { sungHz: 430, expectedHz: 440 }, // A4 a little flat
    { sungHz: 503, expectedHz: 493.9 }, // B4 sharp
  ])(
    'snaps $sungHz Hz to the nearest note, $expectedHz Hz',
    async ({ sungHz, expectedHz }) => {
      const tuned = await retune(sungHz)

      expect(Math.abs(measureHz(tuned, SOURCE_RATE) - expectedHz)).toBeLessThan(
        2,
      )
    },
  )

  /* Not sample for sample: the tracker reads 440 Hz as 439.8 or so, and
   * PSOLA then repeats a grain now and then. To the ear it's the same note. */
  test('leaves a note sung in tune almost as it was', async () => {
    const sung = createTone(440, 1, SOURCE_RATE).samples
    const tuned = await retune(440)
    let product = 0
    let sungEnergy = 0
    let tunedEnergy = 0
    for (let i = 0; i < sung.length; i++) {
      product += sung[i] * tuned[i]
      sungEnergy += sung[i] * sung[i]
      tunedEnergy += tuned[i] * tuned[i]
    }

    expect(product / Math.sqrt(sungEnergy * tunedEnergy)).toBeGreaterThan(0.98)
  })

  test('keeps the timing: same length, silence stays silent', async () => {
    const silence = new Float32Array(SOURCE_RATE / 2)
    const note = createTone(452, 1, SOURCE_RATE).samples
    const source = new Float32Array(silence.length + note.length)
    source.set(note, silence.length)
    const trackNote = createTone(452, 1, TRACK_RATE).samples
    const track = new Float32Array(TRACK_RATE / 2 + trackNote.length)
    track.set(trackNote, TRACK_RATE / 2)

    const tuned = await autotune(
      { samples: source, sampleRate: SOURCE_RATE },
      { samples: track, sampleRate: TRACK_RATE },
    )

    expect(tuned).toHaveLength(source.length)
    expect(
      Math.max(...tuned.subarray(0, silence.length - 400).map(Math.abs)),
    ).toBe(0)
  })
})
