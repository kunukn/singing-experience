/*
 * MediaRecorder only writes lossy AAC or Opus, so lossless takes need the raw
 * samples. This AudioWorklet processor copies each 128-sample block off the
 * audio thread to the page; it writes nothing to its output, so the speakers
 * stay silent.
 */
export const PCM_CAPTURE_PROCESSOR = 'pcm-capture'

/*
 * Plain JavaScript loaded from a Blob URL, as Tone.js loads its worklets, so
 * the bundler needs no worklet setup. The copy's buffer is transferred, not
 * cloned. The first message is a number: where on the context's clock the
 * samples begin, counted in samples.
 */
const PROCESSOR_SOURCE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  hasStarted = false

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel) {
      if (!this.hasStarted) {
        this.hasStarted = true
        this.port.postMessage(currentFrame)
      }
      const copy = channel.slice()
      this.port.postMessage(copy, [copy.buffer])
    }

    return true
  }
}

registerProcessor('${PCM_CAPTURE_PROCESSOR}', PcmCaptureProcessor)
`

export async function loadPcmCaptureProcessor(
  context: BaseAudioContext,
): Promise<void> {
  const url = URL.createObjectURL(
    new Blob([PROCESSOR_SOURCE], { type: 'text/javascript' }),
  )

  try {
    await context.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export type SampleCollector = {
  /* False once the limit is reached; samples past it are dropped. */
  append: (chunk: Float32Array) => boolean
  /* Drops the next `count` samples, for sound from before the take began. */
  skip: (count: number) => void
  join: () => Float32Array
}

/* Grows block by block rather than reserving a full minute, since most takes
 * last a few seconds. */
export function createSampleCollector(maxSamples: number): SampleCollector {
  const chunks: Float32Array[] = []
  let length = 0
  let samplesToSkip = 0

  return {
    skip(count) {
      samplesToSkip = Math.max(0, count)
    },
    append(chunk) {
      const room = maxSamples - length
      if (room <= 0) return false

      const skipped = Math.min(samplesToSkip, chunk.length)
      samplesToSkip -= skipped
      if (skipped === chunk.length) return true

      const kept = chunk.subarray(skipped, skipped + room)
      chunks.push(kept)
      length += kept.length

      return length < maxSamples
    },
    join() {
      const samples = new Float32Array(length)
      let offset = 0
      for (const chunk of chunks) {
        samples.set(chunk, offset)
        offset += chunk.length
      }

      return samples
    },
  }
}
