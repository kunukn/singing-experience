import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { usePitchReplay } from './usePitchReplay'
import type { PitchSample } from './pitchLaneRecorder'

function createMockSamples(count: number, startMidi = 60): PitchSample[] {
  const baseTimestamp = 1000
  return Array.from({ length: count }, (_, i) => ({
    midiNote: startMidi + (i % 5) * 0.5,
    timestamp: baseTimestamp + i * 50,
    isClean: true,
    cents: 0,
  }))
}

/* Minimal Web Audio API stubs */
function createMockAudioContext() {
  const mockGainParam = {
    setValueAtTime: vi.fn().mockReturnThis(),
    linearRampToValueAtTime: vi.fn().mockReturnThis(),
    cancelScheduledValues: vi.fn().mockReturnThis(),
    cancelAndHoldAtTime: vi.fn().mockReturnThis(),
    value: 0,
  }
  const mockFrequencyParam = {
    setValueAtTime: vi.fn().mockReturnThis(),
    linearRampToValueAtTime: vi.fn().mockReturnThis(),
    value: 440,
  }
  const mockGainNode = {
    gain: mockGainParam,
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  /* Every lane gets this one oscillator, so a duet registers two listeners */
  const endedListeners: Array<() => void> = []
  const mockOscillator = {
    type: 'sine',
    frequency: mockFrequencyParam,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      endedListeners.push(listener)
    }),
  }
  /* What the audio thread does once a stopped oscillator reaches its stop time */
  const endOscillators = () => {
    for (const listener of endedListeners.splice(0)) listener()
  }
  const mockCtx = {
    currentTime: 0,
    createGain: vi.fn(() => mockGainNode),
    createOscillator: vi.fn(() => mockOscillator),
    destination: {},
  }

  return {
    mockCtx,
    mockOscillator,
    mockGainNode,
    mockGainParam,
    mockFrequencyParam,
    endOscillators,
  }
}

function mockAudioContextGlobal() {
  const mocks = createMockAudioContext()
  globalThis.AudioContext = class {
    currentTime = mocks.mockCtx.currentTime
    destination = mocks.mockCtx.destination
    createGain = mocks.mockCtx.createGain
    createOscillator = mocks.mockCtx.createOscillator
  } as unknown as typeof AudioContext

  return mocks
}

describe('usePitchReplay', () => {
  let originalAudioContext: typeof globalThis.AudioContext

  beforeEach(() => {
    vi.useFakeTimers()
    originalAudioContext = globalThis.AudioContext
  })

  afterEach(() => {
    vi.useRealTimers()
    globalThis.AudioContext = originalAudioContext
  })

  test('should not be replaying initially', () => {
    const { isReplaying } = usePitchReplay()
    expect(isReplaying.value).toBe(false)
  })

  test('should start replaying when given valid samples', () => {
    const { mockOscillator } = mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory } = usePitchReplay()
    const samples = createMockSamples(10)

    replayPitchHistory({ low: samples })

    expect(isReplaying.value).toBe(true)
    expect(mockOscillator.start).toHaveBeenCalledTimes(1)
    expect(mockOscillator.stop).toHaveBeenCalledTimes(1)
  })

  test('should schedule frequency ramps for each clean sample', () => {
    const { mockFrequencyParam } = mockAudioContextGlobal()

    const { replayPitchHistory } = usePitchReplay()
    const samples = createMockSamples(5)

    replayPitchHistory({ low: samples })

    /* 1 initial setValueAtTime + 5 linearRampToValueAtTime calls */
    expect(mockFrequencyParam.setValueAtTime).toHaveBeenCalledTimes(1)
    expect(mockFrequencyParam.linearRampToValueAtTime).toHaveBeenCalledTimes(5)
  })

  test('should skip samples a stored take marks unclean', () => {
    const { mockFrequencyParam } = mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory } = usePitchReplay()
    /* The recorder only ever writes isClean: true. A take brought back from
     * storage can still carry false, since pitchTakePersistence accepts either
     * boolean, and that is the one way these samples reach a replay. */
    const samples: PitchSample[] = [
      { midiNote: 60, timestamp: 1000, isClean: false, cents: 0 },
      { midiNote: 62, timestamp: 1050, isClean: false, cents: 0 },
    ]

    replayPitchHistory({ low: samples })

    /* All samples are unclean — nothing should play */
    expect(isReplaying.value).toBe(false)
    expect(mockFrequencyParam.linearRampToValueAtTime).not.toHaveBeenCalled()
  })

  test('should stop replaying and disconnect nodes', () => {
    const { mockOscillator, mockGainNode, endOscillators } =
      mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory, stopReplay } = usePitchReplay()
    const samples = createMockSamples(10)

    replayPitchHistory({ low: samples })
    expect(isReplaying.value).toBe(true)
    /* Starting a replay already schedules one stop, for the end of the take */
    expect(mockOscillator.stop).toHaveBeenCalledTimes(1)

    stopReplay()

    expect(isReplaying.value).toBe(false)
    expect(mockOscillator.stop).toHaveBeenCalledTimes(2)
    /* Still sounding through its fade: disconnecting now would click */
    expect(mockOscillator.disconnect).not.toHaveBeenCalled()

    endOscillators()

    expect(mockOscillator.disconnect).toHaveBeenCalled()
    expect(mockGainNode.disconnect).toHaveBeenCalled()
  })

  test('should fade a stopped voice out before the oscillator stops', () => {
    const { mockOscillator, mockGainParam } = mockAudioContextGlobal()

    const { replayPitchHistory, stopReplay } = usePitchReplay()
    replayPitchHistory({ low: createMockSamples(10) })
    mockGainParam.linearRampToValueAtTime.mockClear()

    stopReplay()

    /* Held at its current level, ramped to silence, stopped when silent */
    expect(mockGainParam.cancelAndHoldAtTime).toHaveBeenCalledWith(0)
    expect(mockGainParam.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.02)
    expect(mockOscillator.stop).toHaveBeenLastCalledWith(0.02)
  })

  test('should auto-stop after playback duration elapses', () => {
    mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory } = usePitchReplay()
    const samples = createMockSamples(5)

    replayPitchHistory({ low: samples })
    expect(isReplaying.value).toBe(true)

    /* Total duration: (4 * 50ms) samples + 100ms buffer = 300ms */
    vi.advanceTimersByTime(500)

    expect(isReplaying.value).toBe(false)
  })

  test('should handle empty samples array without error', () => {
    const { isReplaying, replayPitchHistory } = usePitchReplay()

    replayPitchHistory({})

    expect(isReplaying.value).toBe(false)
  })

  test('should give each duet lane its own voice', () => {
    const { mockCtx, mockOscillator } = mockAudioContextGlobal()

    const { replayPitchHistory } = usePitchReplay()

    replayPitchHistory({
      low: createMockSamples(5, 48),
      high: createMockSamples(5, 72),
    })

    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(2)
    expect(mockCtx.createGain).toHaveBeenCalledTimes(2)
    expect(mockOscillator.start).toHaveBeenCalledTimes(2)
  })

  test('should schedule both duet lanes against one shared time origin', () => {
    const { mockFrequencyParam } = mockAudioContextGlobal()

    const { replayPitchHistory } = usePitchReplay()

    /* The low voice opens at t=1000; the high one comes in 200 ms later. That
     * 200 ms gap has to survive playback, or the lanes collapse onto the same
     * downbeat. */
    replayPitchHistory({
      low: [
        { midiNote: 48, timestamp: 1000, isClean: true, cents: 0 },
        { midiNote: 48, timestamp: 1400, isClean: true, cents: 0 },
      ],
      high: [
        { midiNote: 72, timestamp: 1200, isClean: true, cents: 0 },
        { midiNote: 72, timestamp: 1300, isClean: true, cents: 0 },
      ],
    })

    const rampTimes = mockFrequencyParam.linearRampToValueAtTime.mock.calls.map(
      (call) => call[1],
    )

    /* ctx.currentTime is 0 in the mock, so offsets are the absolute times: the
     * low lane at 0 and 0.4 s, the high lane at 0.2 and 0.3 s. Were each lane
     * timed from its own first sample, the high lane would land on 0 and 0.1. */
    expect(rampTimes.toSorted((a, b) => a - b)).toEqual([0, 0.2, 0.3, 0.4])
  })

  test('should ignore a lane that recorded nothing', () => {
    const { mockCtx } = mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory } = usePitchReplay()

    replayPitchHistory({ low: createMockSamples(5), high: [] })

    expect(isReplaying.value).toBe(true)
    expect(mockCtx.createOscillator).toHaveBeenCalledTimes(1)
  })

  test('should tear down every duet voice on stopReplay', () => {
    const { mockOscillator, mockGainNode, endOscillators } =
      mockAudioContextGlobal()

    const { replayPitchHistory, stopReplay } = usePitchReplay()

    replayPitchHistory({
      low: createMockSamples(5, 48),
      high: createMockSamples(5, 72),
    })
    mockOscillator.disconnect.mockClear()
    mockGainNode.disconnect.mockClear()

    stopReplay()
    endOscillators()

    expect(mockOscillator.disconnect).toHaveBeenCalledTimes(2)
    expect(mockGainNode.disconnect).toHaveBeenCalledTimes(2)
  })

  test('should stop previous replay when starting a new one', () => {
    const { mockOscillator, mockGainNode, endOscillators } =
      mockAudioContextGlobal()

    const { replayPitchHistory } = usePitchReplay()
    const samples = createMockSamples(5)

    replayPitchHistory({ low: samples })
    expect(mockOscillator.disconnect).not.toHaveBeenCalled()

    replayPitchHistory({ low: samples })
    endOscillators()

    /* Only tearing a voice down disconnects it, so this is the first replay's
     * voice being dropped. Scheduling the second one disconnects nothing. */
    expect(mockOscillator.disconnect).toHaveBeenCalledTimes(1)
    expect(mockGainNode.disconnect).toHaveBeenCalledTimes(1)
  })

  test('replayProgress should be null initially', () => {
    const { replayProgress } = usePitchReplay()
    expect(replayProgress.value).toBeNull()
  })

  test('replayProgress should be 0 immediately after starting replay', () => {
    mockAudioContextGlobal()

    const { replayProgress, replayPitchHistory } = usePitchReplay()
    const samples = createMockSamples(10)

    replayPitchHistory({ low: samples })

    expect(replayProgress.value).toBe(0)
  })

  test('should finish in half the time when speed is 2', () => {
    mockAudioContextGlobal()

    const { isReplaying, replayPitchHistory } = usePitchReplay()
    /* 10 samples 50ms apart span 450ms; at 2× scaled to 225ms + 100ms buffer = 325ms total */
    const samples = createMockSamples(10)

    replayPitchHistory({ low: samples }, { speed: 2 })
    expect(isReplaying.value).toBe(true)

    /* Halfway through scaled duration — should still be playing */
    vi.advanceTimersByTime(150)
    expect(isReplaying.value).toBe(true)

    /* Past the scaled duration + buffer — should have stopped */
    vi.advanceTimersByTime(300)
    expect(isReplaying.value).toBe(false)
  })

  test('replayProgress should reset to null on stopReplay', () => {
    mockAudioContextGlobal()

    const { replayProgress, replayPitchHistory, stopReplay } = usePitchReplay()
    const samples = createMockSamples(10)

    replayPitchHistory({ low: samples })
    expect(replayProgress.value).toBe(0)

    stopReplay()
    expect(replayProgress.value).toBeNull()
  })
})
