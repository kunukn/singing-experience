// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { DEFAULT_CLARITY_THRESHOLD, MAX_CLARITY_THRESHOLD } from './useSettings'
import { acquireMicStream, releaseMicStream } from '@/utils/microphoneStream'
import { usePitchDetection } from './usePitchDetection'

vi.mock('@/utils/microphoneStream', () => ({
  acquireMicStream: vi.fn(async () => ({})),
  releaseMicStream: vi.fn(),
}))

const SAMPLE_RATE = 48000
/* Longer than the detector's window, so the filters have settled in it */
const MIC_SAMPLES = 8192
const A2_HZ = 110

let micSamples: Float32Array

/* The few nodes the detector builds. Each one computes its output from what is
 * connected to it, and the low-pass really filters: what it does to the signal
 * is what these tests are about. */
class FakeNode {
  source: FakeNode | null = null
  connect(target: FakeNode) {
    target.source = this

    return target
  }
  output(): Float32Array {
    return this.source!.output()
  }
}

class FakeMic extends FakeNode {
  output() {
    return micSamples
  }
}

/* The Web Audio spec's low-pass biquad, Q in decibels */
class FakeBiquad extends FakeNode {
  type = 'lowpass'
  frequency = { value: 350 }
  Q = { value: 1 }
  output() {
    const input = this.source!.output()
    const omega = (2 * Math.PI * this.frequency.value) / SAMPLE_RATE
    const alpha = Math.sin(omega) / (2 * 10 ** (this.Q.value / 20))
    const cosine = Math.cos(omega)
    const output = new Float32Array(input.length)
    for (let i = 0; i < input.length; i++) {
      const fed =
        ((1 - cosine) / 2) *
        (input[i] + 2 * (input[i - 1] ?? 0) + (input[i - 2] ?? 0))
      const fedBack =
        2 * cosine * (output[i - 1] ?? 0) - (1 - alpha) * (output[i - 2] ?? 0)
      output[i] = (fed + fedBack) / (1 + alpha)
    }

    return output
  }
}

class FakeAnalyser extends FakeNode {
  fftSize = 2048
  getFloatTimeDomainData(target: Float32Array) {
    target.set(this.output().subarray(-target.length))
  }
}

class FakeAudioContext {
  sampleRate = SAMPLE_RATE
  createAnalyser = () => new FakeAnalyser()
  createBiquadFilter = () => new FakeBiquad()
  createMediaStreamSource = () => new FakeMic()
  close = vi.fn()
}

/* A voice-like A2 at RMS 0.1, with white hiss the given dB below it. The hiss
 * comes from a seeded generator, so every run hears the same room. */
function singA2(hissDbBelowVoice: number): Float32Array {
  const harmonics = [1, 0.6, 0.4, 0.2]
  const voiceRms = 0.1
  const power = harmonics.reduce((sum, level) => sum + level ** 2 / 2, 0)
  const hissRms = voiceRms * 10 ** (-hissDbBelowVoice / 20)
  let seed = 1

  return Float32Array.from({ length: MIC_SAMPLES }, (_, i) => {
    const voice = harmonics.reduce(
      (sum, level, index) =>
        sum +
        level * Math.sin((2 * Math.PI * A2_HZ * (index + 1) * i) / SAMPLE_RATE),
      0,
    )
    seed = (seed * 16807) % 2147483647 // Park–Miller generator
    const hiss = (seed / 2147483647) * 2 - 1 // −1 to 1, RMS 1/√3

    return (voice * voiceRms) / Math.sqrt(power) + hiss * hissRms * Math.sqrt(3)
  })
}

describe('usePitchDetection - noisy frames', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudioContext)
    useSettings().clarityThreshold.value = DEFAULT_CLARITY_THRESHOLD
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function listen(rescueNoisyFrames: boolean) {
    let detection!: ReturnType<typeof usePitchDetection>
    const wrapper = mount(
      defineComponent({
        setup() {
          detection = usePitchDetection({ rescueNoisyFrames })

          return () => null
        },
      }),
      {
        global: {
          plugins: [
            createPinia(),
            createI18n({ legacy: false, locale: 'en', messages: { en } }),
          ],
        },
      },
    )
    await detection.start()
    vi.advanceTimersByTime(200) // past the onset debounce
    const heard = {
      note: detection.noteInfo.value
        ? `${detection.noteInfo.value.note}${detection.noteInfo.value.octave}`
        : null,
      level: detection.level.value,
    }
    wrapper.unmount()

    return heard
  }

  test('should name a low note that hiss hides from the plain reading', async () => {
    micSamples = singA2(8)

    expect((await listen(false)).note).toBeNull()
    expect((await listen(true)).note).toBe('A2')
  })

  test("should hold the second reading to the singer's clarity setting", async () => {
    micSamples = singA2(8)
    useSettings().clarityThreshold.value = MAX_CLARITY_THRESHOLD

    expect((await listen(true)).note).toBeNull()
  })

  test('should measure the volume before the hiss is filtered out', async () => {
    micSamples = singA2(0)

    expect((await listen(true)).level).toBe((await listen(false)).level)
  })
})

describe('usePitchDetection - opening the mic', () => {
  beforeEach(() => {
    micSamples = new Float32Array(MIC_SAMPLES)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.mocked(releaseMicStream).mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function mountDetection() {
    let detection!: ReturnType<typeof usePitchDetection>
    const wrapper = mount(
      defineComponent({
        setup() {
          detection = usePitchDetection()

          return () => null
        },
      }),
      {
        global: {
          plugins: [
            createPinia(),
            createI18n({ legacy: false, locale: 'en', messages: { en } }),
          ],
        },
      },
    )

    return { wrapper, detection }
  }

  test('should not listen when the page was left while the mic opened', async () => {
    const stream = {} as MediaStream
    let allow!: (stream: MediaStream) => void
    vi.mocked(acquireMicStream).mockReturnValueOnce(
      new Promise((resolve) => {
        allow = resolve
      }),
    )
    const { wrapper, detection } = mountDetection()

    const starting = detection.start()
    wrapper.unmount()
    allow(stream)

    expect(await starting).toBe(false)
    expect(detection.isListening.value).toBe(false)
    expect(releaseMicStream).toHaveBeenCalledExactlyOnceWith(stream)
  })

  test('should start for the newest press when the mic was already opening', async () => {
    let allow!: (stream: MediaStream) => void
    vi.mocked(acquireMicStream).mockReturnValueOnce(
      new Promise((resolve) => {
        allow = resolve
      }),
    )
    const { detection } = mountDetection()

    const earlier = detection.start()
    const newest = detection.start()
    allow({} as MediaStream)

    expect(await earlier).toBe(false)
    expect(await newest).toBe(true)
    expect(detection.isListening.value).toBe(true)
    expect(detection.error.value).toBeNull()
  })

  test('should report a refused mic, and open on the next try', async () => {
    vi.mocked(acquireMicStream).mockRejectedValueOnce(
      new Error('Permission denied'),
    )
    const { detection } = mountDetection()

    expect(await detection.start()).toBe(false)
    expect(detection.error.value).toBe('Permission denied')

    expect(await detection.start()).toBe(true)
    expect(detection.error.value).toBeNull()
  })

  test('should turn the mic off when the page is left while listening', async () => {
    const { wrapper, detection } = mountDetection()
    expect(await detection.start()).toBe(true)
    expect(detection.isListening.value).toBe(true)

    wrapper.unmount()

    expect(detection.isListening.value).toBe(false)
    expect(releaseMicStream).toHaveBeenCalledOnce()
  })
})
