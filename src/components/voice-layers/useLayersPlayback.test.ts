// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, type EffectScope, nextTick, shallowRef } from 'vue'

import {
  createFakeBuffer,
  fakeAudio,
  FakeAudioContext,
  resetFakeAudio,
} from './fakeAudio.mock'
import { DEFAULT_LAYER_SETTINGS } from './layers'
import { NUDGE_MS } from './layerTiming'
import type { MixTrack } from './mixLayers'
import { useLayersPlayback } from './useLayersPlayback'

const createTrack = (
  seconds: number,
  settings: Partial<MixTrack> = {},
): MixTrack => ({
  ...DEFAULT_LAYER_SETTINGS,
  buffer: createFakeBuffer(seconds),
  ...settings,
})

let scope: EffectScope

function setUp(tracks: (MixTrack | null)[]) {
  const current = shallowRef<readonly (MixTrack | null)[]>(tracks)
  scope = effectScope()
  const playback = scope.run(() => useLayersPlayback(() => current.value))!

  return {
    playback,
    async change(slot: number, changes: Partial<MixTrack>) {
      current.value = current.value.with(slot, {
        ...current.value[slot]!,
        ...changes,
      })
      await nextTick()
    },
  }
}

const sounding = () => fakeAudio.sources.filter((source) => !source.isStopped)
const heard = () => sounding().filter((source) => source.level > 0)
const passFrame = () => vi.advanceTimersByTimeAsync(20)

beforeEach(() => {
  resetFakeAudio()
  vi.useFakeTimers()
  vi.stubGlobal('AudioContext', FakeAudioContext)
})

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useLayersPlayback', () => {
  test('should start every track at its own place on one clock', async () => {
    const { playback } = setUp([
      createTrack(5),
      createTrack(5, { offsetMs: 1500 }),
      createTrack(5, {
        offsetMs: -1000,
        trim: { startMs: 2000, endMs: 4000 },
      }),
      null,
    ])
    fakeAudio.clock = 10

    playback.play()
    await flushPromises()

    expect(
      sounding().map(({ startedAt, offset, duration }) => ({
        startedAt,
        offset,
        duration,
      })),
    ).toEqual([
      { startedAt: 10, offset: 0, duration: 5 },
      { startedAt: 11.5, offset: 0, duration: 5 },
      { startedAt: 11, offset: 2, duration: 2 },
    ])
  })

  /* In floating point, a start time minus the same time can land just below 0 */
  test('should play a track wherever it is moved to', async () => {
    const tracks = Array.from({ length: 100 }, (_, nudges) =>
      createTrack(1, { offsetMs: nudges * NUDGE_MS }),
    )
    const { playback } = setUp(tracks)
    fakeAudio.clock = 10.1

    playback.play()
    await flushPromises()

    expect(sounding()).toHaveLength(tracks.length)
  })

  test('should start partway through after a seek, still in time', async () => {
    const { playback } = setUp([
      createTrack(5),
      createTrack(5, { offsetMs: 3000 }),
      createTrack(1),
    ])

    playback.seekTo(2000)
    playback.play()
    await flushPromises()

    /* The third is over by then */
    expect(sounding()).toHaveLength(2)
    expect(sounding()[0]).toMatchObject({ startedAt: 0, offset: 2 })
    expect(sounding()[1]).toMatchObject({ startedAt: 1, offset: 0 })
  })

  test('should bring a switched-on track in without restarting it', async () => {
    const { playback, change } = setUp([
      createTrack(5),
      createTrack(5, { isOn: false }),
    ])
    playback.play()
    await flushPromises()
    expect(heard()).toHaveLength(1)

    await change(1, { isOn: true })
    expect(heard()).toHaveLength(2)

    await change(0, { isOn: false })
    expect(heard()).toHaveLength(1)
    expect(fakeAudio.sources).toHaveLength(2)
  })

  test('should follow a track moved while it plays', async () => {
    const { playback, change } = setUp([createTrack(5), createTrack(5)])
    playback.play()
    await flushPromises()
    const [first, second] = fakeAudio.sources
    fakeAudio.clock = 2

    await change(1, { offsetMs: 500 })

    expect(first.isStopped).toBe(false)
    expect(second.isStopped).toBe(true)
    expect(sounding().at(-1)).toMatchObject({ startedAt: 2, offset: 1.5 })
  })

  test('should return to 0:00 after the last sound', async () => {
    const { playback } = setUp([createTrack(2), createTrack(1)])
    playback.play()
    await flushPromises()

    fakeAudio.clock = 1.5
    await passFrame()
    expect(playback.isPlaying.value).toBe(true)
    expect(playback.positionMs.value).toBe(1500)

    fakeAudio.clock = 2.1
    await passFrame()
    expect(playback.isPlaying.value).toBe(false)
    expect(playback.positionMs.value).toBe(0)
  })

  test('should pause and go on from the same place', async () => {
    const { playback } = setUp([createTrack(5)])
    playback.play()
    await flushPromises()
    fakeAudio.clock = 2
    playback.pause()

    expect(sounding()).toHaveLength(0)
    expect(playback.positionMs.value).toBe(2000)

    fakeAudio.clock = 9
    playback.play()
    await flushPromises()
    expect(sounding()[0]).toMatchObject({ startedAt: 9, offset: 2 })
  })

  test('should show as paused when a call takes the sound', async () => {
    const { playback } = setUp([createTrack(5)])
    playback.play()
    await flushPromises()

    fakeAudio.contexts[0].setState('interrupted')

    expect(playback.isPlaying.value).toBe(false)
  })

  test('should close its context after the fade', async () => {
    const { playback } = setUp([createTrack(5)])
    playback.play()
    await flushPromises()

    playback.pause()
    expect(fakeAudio.contexts[0].state).toBe('running')

    vi.advanceTimersByTime(100)
    expect(fakeAudio.contexts[0].state).toBe('closed')
  })
})
