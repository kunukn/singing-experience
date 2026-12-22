// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, type EffectScope, nextTick, ref } from 'vue'

import {
  type LeadIn,
  type RecordedSound,
  type Take,
  useVoiceRecorder,
} from '@/components/song-analyser/useVoiceRecorder'

import { NO_BEAT } from './beat'
import {
  createFakeBuffer,
  fakeAudio,
  FakeAudioContext,
  resetFakeAudio,
} from '@/utils/fakeAudio.mock'
import { DEFAULT_TRACK_SETTINGS } from './tracks'
import type { MixTrack } from './mixDown'
import { findFirstTrim, useTrackRecording } from './useTrackRecording'

vi.mock('@/components/song-analyser/useVoiceRecorder', async (original) => ({
  ...(await original<
    typeof import('@/components/song-analyser/useVoiceRecorder')
  >()),
  useVoiceRecorder: vi.fn(),
}))

const status = ref<'idle' | 'starting' | 'recording'>('idle')
let isRefused = false
let options: NonNullable<Parameters<typeof useVoiceRecorder>[0]>
let scope: EffectScope

const track: MixTrack = {
  ...DEFAULT_TRACK_SETTINGS,
  buffer: createFakeBuffer(5),
}

function setUp({
  shouldHearTracks = true,
  bpm = NO_BEAT,
  shouldHearBeat = true,
} = {}) {
  const onTake = vi.fn()
  scope = effectScope()
  const recording = scope.run(() =>
    useTrackRecording({
      tracks: () => [track, null, { ...track, isOn: false }, null],
      shouldHearTracks: () => shouldHearTracks,
      bpm: () => bpm,
      shouldHearBeat: () => shouldHearBeat,
      onTake,
    }),
  )!

  return { recording, onTake }
}

/* What the recorder does once the mic is open */
function openMic({
  outputLatency = 0,
  baseLatency = 0,
  micLatency = 0,
} = {}): LeadIn {
  const context = Object.assign(new FakeAudioContext(), {
    outputLatency,
    baseLatency,
  })
  const stream = {
    getAudioTracks: () => [{ getSettings: () => ({ latency: micLatency }) }],
  }

  return options.createLeadIn!(
    context as unknown as AudioContext,
    stream as unknown as MediaStream,
  )
}

const passFrame = () => vi.advanceTimersByTimeAsync(20)

beforeEach(() => {
  resetFakeAudio()
  vi.useFakeTimers()
  status.value = 'idle'
  isRefused = false
  vi.mocked(useVoiceRecorder).mockImplementation((given) => {
    options = given!

    return {
      status,
      start: async () => {
        if (!isRefused) status.value = 'starting'
      },
      stop: vi.fn(),
    } as unknown as ReturnType<typeof useVoiceRecorder>
  })
})

afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('useTrackRecording', () => {
  test('should tick for two seconds and then start the tracks', async () => {
    const { recording } = setUp()
    await recording.start(1)

    const { startsAt } = openMic()

    expect(
      fakeAudio.oscillators.map(({ startedAt }) => startedAt - startsAt),
    ).toEqual([-2, -4 / 3, -2 / 3].map((second) => expect.closeTo(second)))
    const [heard, switchedOff] = fakeAudio.sources
    expect(heard.startedAt).toBe(startsAt)
    expect(heard.level).toBeGreaterThan(0)
    expect(switchedOff.level).toBe(0)
  })

  test('should only tick when the singer does not want the tracks', async () => {
    const { recording } = setUp({ shouldHearTracks: false })
    await recording.start(1)

    openMic()

    expect(fakeAudio.oscillators).toHaveLength(3)
    expect(fakeAudio.sources).toHaveLength(0)
  })

  test('should count 3, 2, 1 and then follow the take', async () => {
    const { recording } = setUp()
    await recording.start(1)
    const { startsAt } = openMic()

    const shown: (number | null)[] = []
    for (const second of [-1.9, -1, -0.1, 0.5]) {
      fakeAudio.clock = startsAt + second
      await passFrame()
      shown.push(recording.countIn.value)
    }

    expect(shown).toEqual([3, 2, 1, null])
    expect(recording.positionMs.value).toBeCloseTo(500)
  })

  test('should count in three beats at the tempo', async () => {
    const { recording } = setUp({ bpm: 120, shouldHearBeat: false })
    await recording.start(1)
    const { startsAt } = openMic()

    expect(
      fakeAudio.oscillators.map(({ startedAt }) => startedAt - startsAt),
    ).toEqual([-1.5, -1, -0.5].map((second) => expect.closeTo(second)))

    const shown: unknown[] = []
    for (const second of [-1.4, -0.1, 0.1, 0.6]) {
      fakeAudio.clock = startsAt + second
      await passFrame()
      shown.push([recording.countIn.value, recording.beat.value])
    }

    expect(shown).toEqual([
      [3, 2],
      [1, 4],
      [null, 1],
      [null, 2],
    ])
  })

  test('should tick on every beat until the longest take ends', async () => {
    const { recording } = setUp({ bpm: 120 })
    await recording.start(1)
    const { startsAt } = openMic()

    const ticks = fakeAudio.oscillators.map(
      ({ startedAt }) => startedAt - startsAt,
    )
    /* 60 seconds at 120 BPM, after 3 to count in */
    expect(ticks).toHaveLength(123)
    expect(ticks[3]).toBeCloseTo(0)
    expect(ticks[4]).toBeCloseTo(0.5)
    expect(ticks.at(-1)).toBeCloseTo(59.5)
  })

  test('should show the beat when it is heard, not when it is sent out', async () => {
    const { recording } = setUp({ bpm: 120 })
    await recording.start(1)
    const { startsAt } = openMic({ outputLatency: 0.2 })

    fakeAudio.clock = startsAt + 0.1
    await passFrame()
    expect([recording.countIn.value, recording.beat.value]).toEqual([1, 4])

    fakeAudio.clock = startsAt + 0.3
    await passFrame()
    expect([recording.countIn.value, recording.beat.value]).toEqual([null, 1])
    expect(recording.positionMs.value).toBeCloseTo(100)
  })

  test('should show no beat without a tempo', async () => {
    const { recording } = setUp()
    await recording.start(1)
    const { startsAt } = openMic()

    fakeAudio.clock = startsAt + 0.5
    await passFrame()

    expect(recording.positionMs.value).toBeCloseTo(500)
    expect(recording.beat.value).toBeNull()
  })

  test('should add up the delays the browser reports, within reason', async () => {
    setUp()

    expect(
      openMic({
        outputLatency: 0.03,
        baseLatency: 0.01,
        micLatency: 0.02,
      }).readLatencySeconds(),
    ).toBeCloseTo(0.06)
    expect(openMic({ outputLatency: 30 }).readLatencySeconds()).toBe(0.5)
  })

  test('should hand the take to the slot it was recorded in', async () => {
    const { recording, onTake } = setUp()
    await recording.start(2)
    status.value = 'recording'
    await nextTick()

    const take = {} as Take
    /* As the recorder does: idle first, then the take */
    status.value = 'idle'
    options.onTake!(take, {
      samples: new Float32Array(48000),
      sampleRate: 48000,
    })
    await nextTick()

    expect(onTake).toHaveBeenCalledWith(2, take, null)
    expect(recording.slot.value).toBeNull()
  })

  test('should free the slot when recording is not supported', async () => {
    isRefused = true
    const { recording } = setUp()

    await recording.start(2)

    expect(recording.slot.value).toBeNull()
  })
})

describe('findFirstTrim', () => {
  const SAMPLE_RATE = 8000

  function createSound(quietSeconds: number, toneSeconds: number) {
    const samples = new Float32Array(
      (2 * quietSeconds + toneSeconds) * SAMPLE_RATE,
    )
    for (let i = 0; i < toneSeconds * SAMPLE_RATE; i++) {
      samples[quietSeconds * SAMPLE_RATE + i] =
        0.5 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE)
    }

    return { samples, sampleRate: SAMPLE_RATE } satisfies RecordedSound
  }

  test('should put the handles around the singing', () => {
    const trim = findFirstTrim(createSound(2, 3))!

    /* A little room is kept on both sides for a breath and the fade */
    expect(trim.startMs).toBeGreaterThan(1500)
    expect(trim.startMs).toBeLessThanOrEqual(2000)
    expect(trim.endMs).toBeGreaterThanOrEqual(5000)
    expect(trim.endMs).toBeLessThan(5500)
  })

  test('should leave a silent take whole', () => {
    expect(findFirstTrim(createSound(1, 0))).toBeNull()
  })
})
