import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const SAMPLE_RATE = 8000

function createSource() {
  return {
    samples: Float32Array.from(
      { length: SAMPLE_RATE },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE),
    ),
    sampleRate: SAMPLE_RATE,
  }
}

/* Answers each job with a marker, or fails to start, like a script that
 * didn't load */
class FakeWorker extends EventTarget {
  static created = 0
  static willFail = false
  static answer = Float32Array.of(42)

  constructor() {
    super()
    FakeWorker.created++
  }

  postMessage({ id }: { id: number }) {
    queueMicrotask(() => {
      this.dispatchEvent(
        FakeWorker.willFail
          ? new Event('error')
          : new MessageEvent('message', {
              data: { id, samples: FakeWorker.answer },
            }),
      )
    })
  }

  terminate() {}
}

/* The client remembers its worker at module level: a fresh copy per test */
async function loadClient() {
  vi.resetModules()

  return import('./pitchWorkerClient')
}

beforeEach(() => {
  FakeWorker.created = 0
  FakeWorker.willFail = false
  vi.stubGlobal('Worker', FakeWorker)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('pitchWorkerClient', () => {
  test('should hand the job to one worker and return its answer', async () => {
    const { shiftPitchOffPage } = await loadClient()

    const first = await shiftPitchOffPage(createSource(), 7)
    const second = await shiftPitchOffPage(createSource(), -7)

    expect(first).toBe(FakeWorker.answer)
    expect(second).toBe(FakeWorker.answer)
    expect(FakeWorker.created).toBe(1)
  })

  test('should finish the job on the page when the worker fails to start', async () => {
    FakeWorker.willFail = true
    const { shiftPitchOffPage } = await loadClient()
    const source = createSource()

    const shifted = await shiftPitchOffPage(source, 7)
    await shiftPitchOffPage(source, 7)

    expect(shifted).not.toBe(FakeWorker.answer)
    expect(shifted).toHaveLength(source.samples.length)
    /* Doesn't keep trying a worker that can't start */
    expect(FakeWorker.created).toBe(1)
  })

  test('should run on the page where workers are missing', async () => {
    vi.stubGlobal('Worker', undefined)
    const { shiftPitchOffPage } = await loadClient()
    const source = createSource()

    const shifted = await shiftPitchOffPage(source, -7)

    expect(shifted).toHaveLength(source.samples.length)
  })
})
