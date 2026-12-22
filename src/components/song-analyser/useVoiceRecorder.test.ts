// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

import { useVoiceTakeStore } from '@/stores/useVoiceTakeStore'
import { acquireMicStream, releaseMicStream } from '@/utils/microphoneStream'

import { loadPcmCaptureProcessor } from './pcmCapture'
import {
  DEFAULT_RECORDING_BIT_DEPTH,
  useRecordingBitDepth,
} from './recordingQuality'
import { MAX_RECORDING_MS, useVoiceRecorder } from './useVoiceRecorder'

vi.mock('@/components/song-analyser/takePersistence', () => ({
  saveTake: vi.fn(() => Promise.resolve()),
  loadTake: vi.fn(() => Promise.resolve(null)),
  deleteSavedTake: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/utils/microphoneStream', () => ({
  acquireMicStream: vi.fn(),
  releaseMicStream: vi.fn(),
}))

vi.mock('./pcmCapture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pcmCapture')>()),
  loadPcmCaptureProcessor: vi.fn(),
}))

/* Low, so a test can hand over a whole minute of samples cheaply. */
const SAMPLE_RATE = 1000

/* What a saved take says about itself, read from the 44-byte WAV header: bits
 * per sample at byte 34 and the size of the sound data at byte 40. */
async function readWavHeader(blob: Blob) {
  const view = new DataView(await blob.arrayBuffer())
  const bitsPerSample = view.getUint16(34, true)
  const dataBytes = view.getUint32(40, true)

  return { bitsPerSample, sampleCount: dataBytes / (bitsPerSample / 8) }
}

class FakeAudioContext extends EventTarget {
  static latest: FakeAudioContext

  sampleRate = SAMPLE_RATE
  currentTime = 0
  state: AudioContextState = 'running'
  destination = {}

  constructor() {
    super()
    FakeAudioContext.latest = this
  }

  resume() {
    return Promise.resolve()
  }

  close() {
    this.state = 'closed'

    return Promise.resolve()
  }

  createMediaStreamSource() {
    return { connect: vi.fn(), disconnect: vi.fn() }
  }

  suspend() {
    this.state = 'suspended'
    this.dispatchEvent(new Event('statechange'))
  }
}

/* Like a real MessagePort: 'message' listeners hear nothing until start(). */
class FakeMessagePort extends EventTarget {
  isStarted = false

  start() {
    this.isStarted = true
  }
}

class FakeAudioWorkletNode extends EventTarget {
  static latest: FakeAudioWorkletNode

  port = new FakeMessagePort()

  connect = vi.fn()
  disconnect = vi.fn()

  constructor() {
    super()
    FakeAudioWorkletNode.latest = this
  }

  deliver(samples: Float32Array | number) {
    if (!this.port.isStarted) return

    this.port.dispatchEvent(new MessageEvent('message', { data: samples }))
  }
}

/* A new track for every test: each recorder listens on its track for the mic
 * going away, and a shared one would also reach the recorders of earlier
 * tests. */
let track: EventTarget
let stream: MediaStream

function createTone(seconds: number) {
  return Float32Array.from(
    { length: seconds * SAMPLE_RATE },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * 100 * i) / SAMPLE_RATE),
  )
}

const createSilence = (seconds: number) =>
  new Float32Array(seconds * SAMPLE_RATE)

let scope: EffectScope

function createRecorder() {
  scope = effectScope()

  return scope.run(() => useVoiceRecorder())!
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  useRecordingBitDepth().value = DEFAULT_RECORDING_BIT_DEPTH
  track = Object.assign(new EventTarget(), {
    getSettings: () => ({ autoGainControl: false }),
  })
  stream = { getAudioTracks: () => [track] } as unknown as MediaStream
  vi.useFakeTimers()
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.stubGlobal('AudioWorkletNode', FakeAudioWorkletNode)
  vi.mocked(loadPcmCaptureProcessor).mockReset().mockResolvedValue()
  vi.mocked(acquireMicStream).mockReset().mockResolvedValue(stream)
  vi.mocked(releaseMicStream).mockReset()
})

afterEach(() => {
  scope?.stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useVoiceRecorder', () => {
  test('should hand the take to onTake and leave the Song Analyser alone', async () => {
    const onTake = vi.fn()
    scope = effectScope()
    const recorder = scope.run(() => useVoiceRecorder({ onTake }))!

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.stop()

    expect(onTake).toHaveBeenCalledTimes(1)
    expect(onTake.mock.calls[0][0].stopReason).toBe('user')
    expect(useVoiceTakeStore().take).toBeNull()
  })

  test('should save a trimmed 16-bit WAV and release the mic on stop', async () => {
    const recorder = createRecorder()

    await recorder.start()
    expect(recorder.status.value).toBe('recording')

    FakeAudioWorkletNode.latest.deliver(createSilence(1))
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    FakeAudioWorkletNode.latest.deliver(createSilence(1))
    recorder.stop()

    const take = useVoiceTakeStore().take
    expect(recorder.status.value).toBe('idle')
    expect(releaseMicStream).toHaveBeenCalledWith(stream)
    expect(FakeAudioContext.latest.state).toBe('closed')
    expect(take?.mimeType).toBe('audio/wav')
    expect(take?.stopReason).toBe('user')

    /* The whole 1 s tone is kept and the 2 s of silence around it is not. */
    const wav = await readWavHeader(take!.blob)
    expect(wav.bitsPerSample).toBe(16)
    expect(wav.sampleCount).toBeGreaterThanOrEqual(1 * SAMPLE_RATE)
    expect(wav.sampleCount).toBeLessThan(2 * SAMPLE_RATE)
  })

  test('should save 24-bit when Studio quality was picked before the take', async () => {
    const recorder = createRecorder()
    useRecordingBitDepth().value = 24

    await recorder.start()
    /* Changing it mid-take must not affect this take. */
    useRecordingBitDepth().value = 16
    FakeAudioWorkletNode.latest.deliver(createSilence(1))
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    FakeAudioWorkletNode.latest.deliver(createSilence(1))
    recorder.stop()

    const wav = await readWavHeader(useVoiceTakeStore().take!.blob)
    expect(wav.bitsPerSample).toBe(24)
    expect(wav.sampleCount).toBeGreaterThanOrEqual(1 * SAMPLE_RATE)
  })

  test('should stop itself at the time limit', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    vi.advanceTimersByTime(MAX_RECORDING_MS + 500)

    expect(useVoiceTakeStore().take?.stopReason).toBe('limit')
  })

  test('should stop itself once a full minute of samples has arrived', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(MAX_RECORDING_MS / 1000))

    expect(recorder.status.value).toBe('idle')
    expect(useVoiceTakeStore().take?.stopReason).toBe('limit')
  })

  test.each(['ended', 'mute'])(
    'should keep what was sung when the track fires %s',
    async (eventName) => {
      const recorder = createRecorder()

      await recorder.start()
      FakeAudioWorkletNode.latest.deliver(createTone(1))
      track.dispatchEvent(new Event(eventName))

      expect(useVoiceTakeStore().take?.stopReason).toBe('interrupted')
      expect(recorder.status.value).toBe('idle')
    },
  )

  test('should keep what was sung when the audio context is suspended', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    FakeAudioContext.latest.suspend()

    expect(useVoiceTakeStore().take?.stopReason).toBe('interrupted')
  })

  test('should report an empty take when no samples arrived', async () => {
    const recorder = createRecorder()

    await recorder.start()
    recorder.stop()

    expect(recorder.errorKey.value).toBe('songAnalyser.emptyTake')
    expect(useVoiceTakeStore().take).toBeNull()
  })

  test('should report a blocked microphone and close the audio context', async () => {
    vi.mocked(acquireMicStream).mockRejectedValue(
      new DOMException('blocked', 'NotAllowedError'),
    )
    const recorder = createRecorder()

    await recorder.start()

    expect(recorder.errorKey.value).toBe('errors.microphoneDenied')
    expect(recorder.status.value).toBe('idle')
    expect(FakeAudioContext.latest.state).toBe('closed')
  })

  test('should report a browser without AudioWorklet', async () => {
    vi.stubGlobal('AudioWorkletNode', undefined)
    const recorder = createRecorder()

    await recorder.start()

    expect(recorder.errorKey.value).toBe('songAnalyser.notSupported')
    expect(acquireMicStream).not.toHaveBeenCalled()
  })

  test('should report and release the mic when the capture processor fails to load', async () => {
    vi.mocked(loadPcmCaptureProcessor).mockRejectedValue(new Error('blocked'))
    const recorder = createRecorder()

    await recorder.start()

    expect(recorder.errorKey.value).toBe('songAnalyser.notSupported')
    expect(recorder.status.value).toBe('idle')
    expect(releaseMicStream).toHaveBeenCalledWith(stream)
  })

  test('should keep the take and release the mic when leaving mid-take', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    scope.stop()

    expect(releaseMicStream).toHaveBeenCalledWith(stream)
    expect(useVoiceTakeStore().take?.stopReason).toBe('interrupted')
  })

  test('should replace the previous take when a new one stops', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.stop()
    const firstTake = useVoiceTakeStore().take

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.stop()

    expect(useVoiceTakeStore().take).not.toBe(firstTake)
    expect(useVoiceTakeStore().take?.stopReason).toBe('user')
  })

  test('should throw a take away on cancel and keep the one before', async () => {
    const recorder = createRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.stop()
    const firstTake = useVoiceTakeStore().take

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.cancel()
    /* Closing the context must not count as an interruption that keeps it */
    await vi.runAllTimersAsync()

    expect(recorder.status.value).toBe('idle')
    expect(recorder.errorKey.value).toBeNull()
    expect(releaseMicStream).toHaveBeenLastCalledWith(stream)
    expect(FakeAudioContext.latest.state).toBe('closed')
    expect(useVoiceTakeStore().take).toBe(firstTake)
  })

  test('should ignore cancel when not recording', () => {
    const onTake = vi.fn()
    scope = effectScope()
    const recorder = scope.run(() => useVoiceRecorder({ onTake }))!

    recorder.cancel()

    expect(recorder.status.value).toBe('idle')
    expect(onTake).not.toHaveBeenCalled()
  })
})

describe('useVoiceRecorder - lead-in', () => {
  /* The take begins 3 s in, with the context's clock at 0 */
  const STARTS_AT = 3

  function createLeadInRecorder({ latencySeconds = 0 } = {}) {
    const onTake = vi.fn()
    const stopLeadIn = vi.fn()
    scope = effectScope()
    const recorder = scope.run(() =>
      useVoiceRecorder({
        onTake,
        shouldKeepSilence: true,
        createLeadIn: () => ({
          startsAt: STARTS_AT,
          readLatencySeconds: () => latencySeconds,
          stop: stopLeadIn,
        }),
      }),
    )!

    return { recorder, onTake, stopLeadIn }
  }

  test('should start the take on the lead-in time, minus the latency', async () => {
    const { recorder, onTake } = createLeadInRecorder({ latencySeconds: 0.25 })

    await recorder.start()
    expect(recorder.status.value).toBe('starting')
    /* The first sample was captured 1 s in, so 2 s of it is count-in */
    FakeAudioWorkletNode.latest.deliver(1 * SAMPLE_RATE)
    FakeAudioWorkletNode.latest.deliver(createTone(2))
    vi.advanceTimersByTime(STARTS_AT * 1000)
    expect(recorder.status.value).toBe('recording')

    FakeAudioWorkletNode.latest.deliver(createSilence(1))
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    recorder.stop()

    /* The quiet second stays: it holds the timing */
    const [take, sound] = onTake.mock.calls[0]
    const wav = await readWavHeader(take.blob)
    expect(wav.sampleCount).toBe(1.75 * SAMPLE_RATE)
    expect(sound.samples).toHaveLength(1.75 * SAMPLE_RATE)
    expect(sound.samples.slice(0, 0.75 * SAMPLE_RATE)).toEqual(
      createSilence(0.75),
    )
  })

  test.each([
    ['stop', () => {}],
    ['the mic going away', () => track.dispatchEvent(new Event('ended'))],
  ])('should hand over no take after %s in the lead-in', async (how, act) => {
    const { recorder, onTake, stopLeadIn } = createLeadInRecorder()

    await recorder.start()
    FakeAudioWorkletNode.latest.deliver(createTone(1))
    if (how === 'stop') recorder.stop()
    else act()
    vi.advanceTimersByTime(STARTS_AT * 1000)

    expect(recorder.status.value).toBe('idle')
    expect(recorder.errorKey.value).toBeNull()
    expect(onTake).not.toHaveBeenCalled()
    expect(stopLeadIn).toHaveBeenCalledOnce()
    expect(releaseMicStream).toHaveBeenCalledWith(stream)
  })

  test('should let go of the mic when the lead-in fails', async () => {
    scope = effectScope()
    const recorder = scope.run(() =>
      useVoiceRecorder({
        createLeadIn: () => {
          throw new RangeError('no sound')
        },
      }),
    )!

    await expect(recorder.start()).rejects.toThrow('no sound')

    expect(recorder.status.value).toBe('idle')
    expect(recorder.errorKey.value).toBe('songAnalyser.emptyTake')
    expect(releaseMicStream).toHaveBeenCalledWith(stream)
    expect(FakeAudioContext.latest.state).toBe('closed')
  })

  test('should let the lead-in fade before closing the context', async () => {
    const { recorder } = createLeadInRecorder()
    await recorder.start()

    recorder.stop()
    expect(FakeAudioContext.latest.state).toBe('running')

    vi.advanceTimersByTime(100)
    expect(FakeAudioContext.latest.state).toBe('closed')
  })
})
