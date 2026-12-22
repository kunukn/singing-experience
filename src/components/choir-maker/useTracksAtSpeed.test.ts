// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, type EffectScope, shallowRef } from 'vue'

import type { TakeSource } from '@/components/song-analyser/pitchTrack'
import { createFakeBuffer } from '@/utils/fakeAudio.mock'

import type { MixTrack } from './mixDown'
import { DEFAULT_TRACK_SETTINGS } from './tracks'
import { useTracksAtSpeed } from './useTracksAtSpeed'

type Stretch = { speed: number; finish: () => void; fail: () => void }

/* Each stretch asked for, waiting for the test to finish it */
let stretches: Stretch[] = []

vi.mock('@/components/voice-effects/pitchWorkerClient', () => ({
  stretchTimeOffPage: ({ samples }: TakeSource, speed: number) =>
    new Promise((resolve, reject) => {
      stretches.push({
        speed,
        finish: () => resolve(new Float32Array(samples.length / speed)),
        fail: () => reject(new Error('no worker')),
      })
    }),
}))

class FakeAudioBuffer {
  length: number
  sampleRate: number
  constructor({ length, sampleRate }: { length: number; sampleRate: number }) {
    this.length = length
    this.sampleRate = sampleRate
  }
  get duration() {
    return this.length / this.sampleRate
  }
  copyToChannel() {}
}

const createMixTrack = (
  seconds: number,
  settings: Partial<MixTrack> = {},
): MixTrack => ({
  ...DEFAULT_TRACK_SETTINGS,
  buffer: Object.assign(createFakeBuffer(seconds), { sampleRate: 48000 }),
  ...settings,
})

let scope: EffectScope

async function setUp(initial: (MixTrack | null)[], initialSpeed = 1) {
  const tracks = shallowRef<readonly (MixTrack | null)[]>(initial)
  const speed = shallowRef(initialSpeed)
  scope = effectScope()
  const result = scope.run(() =>
    useTracksAtSpeed(
      () => tracks.value,
      () => speed.value,
    ),
  )!
  await flushPromises()

  return {
    ...result,
    /* Heard length of each track in seconds */
    lengths: () =>
      result.played.value.tracks.map((track) => track?.buffer.duration ?? null),
    async pick(newSpeed: number) {
      speed.value = newSpeed
      await flushPromises()
    },
    async setTrack(slot: number, track: MixTrack | null) {
      tracks.value = tracks.value.with(slot, track)
      await flushPromises()
    },
  }
}

async function finishAll() {
  for (let index = 0; index < stretches.length; index++) {
    stretches[index].finish()
    await flushPromises()
  }
}

beforeEach(() => {
  stretches = []
  vi.stubGlobal('AudioBuffer', FakeAudioBuffer)
})

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

describe('useTracksAtSpeed', () => {
  test('should change speed only once every track can', async () => {
    const { played, lengths, isChangingSpeed, pick } = await setUp([
      createMixTrack(2),
      createMixTrack(3),
      null,
    ])

    await pick(0.5)
    stretches[0].finish()
    await flushPromises()
    expect(played.value.speed).toBe(1)
    expect(lengths()).toEqual([2, 3, null])
    expect(isChangingSpeed.value).toBe(true)

    stretches[1].finish()
    await flushPromises()
    expect(played.value.speed).toBe(0.5)
    expect(lengths()).toEqual([4, 6, null])
    expect(isChangingSpeed.value).toBe(false)

    await pick(1)
    expect(lengths()).toEqual([2, 3, null])
  })

  test('should keep the tracks lined up at another speed', async () => {
    const { played, pick } = await setUp([
      createMixTrack(6, {
        offsetMs: 1000,
        trim: { startMs: 500, endMs: 5000 },
        splits: [{ takeMs: 3000, shiftMs: -200 }],
      }),
    ])

    await pick(2)
    await finishAll()

    expect(played.value.tracks[0]).toMatchObject({
      offsetMs: 500,
      trim: { startMs: 250, endMs: 2500 },
      splits: [{ takeMs: 1500, shiftMs: -100 }],
    })
  })

  test('should follow a move and share a sound without a new stretch', async () => {
    const track = createMixTrack(2)
    const { played, lengths, pick, setTrack } = await setUp([track, null])
    await pick(0.5)
    await finishAll()

    await setTrack(0, { ...track, offsetMs: 300 })
    await setTrack(1, { ...track })

    expect(played.value.tracks[0]!.offsetMs).toBe(600)
    expect(lengths()).toEqual([4, 4])
    expect(stretches).toHaveLength(1)
  })

  test('should go to the speed picked last', async () => {
    const { played, pick } = await setUp([createMixTrack(3)])

    await pick(0.5)
    await pick(1.5)
    stretches[1].finish()
    await flushPromises()
    stretches[0].finish()
    await flushPromises()

    expect(played.value.speed).toBe(1.5)
    expect(played.value.tracks[0]!.buffer.duration).toBe(2)
  })

  /* Its sound in the new key is another buffer */
  test('should go on with the old key until the new one is stretched', async () => {
    const { played, pick, setTrack } = await setUp([createMixTrack(2)])
    await pick(0.5)
    await finishAll()
    const before = played.value.tracks[0]!.buffer

    await setTrack(0, createMixTrack(2))
    expect(played.value.tracks[0]!.buffer).toBe(before)

    await finishAll()
    expect(played.value.tracks[0]!.buffer).not.toBe(before)
  })

  test('should stay at the speed before when one cannot be made', async () => {
    const { played, hasSpeedFailed, isChangingSpeed, pick } = await setUp([
      createMixTrack(2),
    ])
    await pick(0.5)
    stretches[0].fail()
    await flushPromises()
    expect(hasSpeedFailed.value).toBe(true)
    expect(isChangingSpeed.value).toBe(false)
    expect(played.value.speed).toBe(1)

    await pick(0.75)
    await finishAll()
    expect(hasSpeedFailed.value).toBe(false)
    expect(played.value.speed).toBe(0.75)
  })
})
