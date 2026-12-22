// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'

import type { TakeSource } from '@/components/song-analyser/pitchTrack'
import type { RetuneOptions } from '@/components/voice-effects/autotune'

import { DEFAULT_TRACK_SETTINGS, type Track } from './tracks'
import { useTrackSounds } from './useTrackSounds'

type Retune = {
  transpose: number
  isAutotuneOn: boolean
  finish: () => void
  fail: () => void
}

const decodeAudioData = vi.fn()
/* Each new key asked for, waiting for the test to finish it */
let retunes: Retune[] = []

vi.mock('@/components/song-analyser/decodeTake', () => ({
  decodeTake: async () => ({ samples: new Float32Array(1), sampleRate: 1 }),
}))
vi.mock('@/components/voice-effects/pitchWorkerClient', () => ({
  findPitchTrackOffPage: async () => ({}),
  retuneOffPage: (
    { samples }: TakeSource,
    _track: unknown,
    { transpose, isAutotuneOn }: RetuneOptions,
  ) =>
    new Promise((resolve, reject) => {
      retunes.push({
        transpose,
        isAutotuneOn,
        finish: () => resolve(new Float32Array(samples.length)),
        fail: () => reject(new Error('no worker')),
      })
    }),
}))

class FakeAudioBuffer {
  samples: Float32Array
  sampleRate: number
  constructor({ length, sampleRate }: { length: number; sampleRate: number }) {
    this.samples = new Float32Array(length)
    this.sampleRate = sampleRate
  }
  get duration() {
    return this.samples.length / this.sampleRate
  }
  getChannelData() {
    return this.samples
  }
  copyToChannel(samples: Float32Array) {
    this.samples.set(samples)
  }
}

const createTrack = (settings: Partial<Track> = {}): Track => ({
  ...DEFAULT_TRACK_SETTINGS,
  take: {
    blob: new Blob(['take']),
    mimeType: 'audio/wav',
    recordedAt: new Date(),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  },
  ...settings,
})

/* Lets every promise that can go on do so */
const settle = () => new Promise((resolve) => setTimeout(resolve))

let scope = effectScope()

async function setUp(initial: (Track | null)[]) {
  const tracks = shallowRef<readonly (Track | null)[]>(initial)
  const result = scope.run(() => useTrackSounds(() => tracks.value))!
  await settle()

  return {
    ...result,
    async setKey(slot: number, transpose: number) {
      tracks.value = tracks.value.with(slot, {
        ...tracks.value[slot]!,
        transpose,
      })
      await nextTick()
      await settle()
    },
    async setTrack(slot: number, track: Track | null) {
      tracks.value = tracks.value.with(slot, track)
      await nextTick()
      await settle()
    },
  }
}

beforeEach(() => {
  scope = effectScope()
  retunes = []
  decodeAudioData
    .mockReset()
    .mockImplementation(
      async () => new FakeAudioBuffer({ length: 4800, sampleRate: 48000 }),
    )
  vi.stubGlobal('AudioBuffer', FakeAudioBuffer)
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = decodeAudioData
    },
  )
})

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

describe('useTrackSounds', () => {
  test('should read a take once, however many copies share it', async () => {
    const track = createTrack()
    const { sounds, setTrack } = await setUp([track, null])

    await setTrack(1, { ...track })

    expect(sounds.value[1]).not.toBeNull()
    expect(sounds.value[1]).toBe(sounds.value[0])
    expect(decodeAudioData).toHaveBeenCalledOnce()
  })

  test('should go on with the old sound until the new key is made', async () => {
    const { sounds, changingSlots, isReading, setKey } = await setUp([
      createTrack(),
    ])
    const asSung = sounds.value[0]

    await setKey(0, 3)
    expect(sounds.value[0]).toBe(asSung)
    expect(changingSlots.value).toEqual([true])
    expect(isReading.value).toBe(false)

    retunes[0].finish()
    await settle()
    const changed = sounds.value[0]
    expect(changed).not.toBe(asSung)
    expect(changed!.durationMs).toBe(asSung!.durationMs)
    expect(changingSlots.value).toEqual([false])

    /* From one new key to the next, not back through the key sung */
    await setKey(0, 4)
    expect(sounds.value[0]).toBe(changed)
  })

  test('should change the key of a copy alone', async () => {
    const track = createTrack()
    const { sounds, setKey } = await setUp([track, { ...track }])
    const asSung = sounds.value[0]

    await setKey(1, 7)
    retunes[0].finish()
    await settle()

    expect(sounds.value[0]).toBe(asSung)
    expect(sounds.value[1]).not.toBe(asSung)
  })

  test('should skip the keys passed on the way to the newest', async () => {
    const { sounds, changingSlots, setKey } = await setUp([createTrack()])
    const asSung = sounds.value[0]

    for (const transpose of [1, 2, 3, 4]) await setKey(0, transpose)
    retunes[0].finish()
    await settle()

    /* A key no longer wanted is never heard */
    expect(sounds.value[0]).toBe(asSung)
    expect(retunes.map(({ transpose }) => transpose)).toEqual([1, 4])

    retunes[1].finish()
    await settle()
    expect(changingSlots.value).toEqual([false])
    expect(sounds.value[0]).not.toBe(asSung)
  })

  /* As after a reload: as sung would be the wrong notes */
  test('should wait for the key of a track that opens in another', async () => {
    const { sounds, isReading, mixTracks } = await setUp([
      createTrack({ transpose: -5 }),
    ])

    expect(isReading.value).toBe(true)
    expect(sounds.value).toEqual([null])
    expect(mixTracks.value).toEqual([null])

    retunes[0].finish()
    await settle()
    expect(isReading.value).toBe(false)
    expect(mixTracks.value[0]).not.toBeNull()
  })

  test('should autotune one track in its key and leave its copy alone', async () => {
    const track = createTrack({ transpose: 4 })
    const { sounds, setTrack } = await setUp([track, null])
    retunes[0].finish()
    await settle()
    const inKey = sounds.value[0]

    await setTrack(1, { ...track, isAutotuneOn: true })
    retunes[1].finish()
    await settle()

    expect(retunes[1]).toMatchObject({ transpose: 4, isAutotuneOn: true })
    expect(sounds.value[0]).toBe(inKey)
    expect(sounds.value[1]).not.toBe(inKey)
  })

  test('should go straight back to the voice as sung', async () => {
    const track = createTrack()
    const { sounds, changingSlots, setTrack } = await setUp([track])
    const asSung = sounds.value[0]
    await setTrack(0, { ...track, isAutotuneOn: true })
    retunes[0].finish()
    await settle()
    expect(sounds.value[0]).not.toBe(asSung)

    await setTrack(0, track)

    expect(sounds.value[0]).toBe(asSung)
    expect(changingSlots.value).toEqual([false])
    expect(retunes).toHaveLength(1)
  })

  test('should say when it is autotune that failed', async () => {
    const { failures } = await setUp([createTrack({ isAutotuneOn: true })])
    retunes[0].fail()
    await settle()

    expect(failures.value).toEqual(['autotune'])
  })

  test('should tell a take that cannot be read from a failed key', async () => {
    const { failures, sounds, setKey, setTrack } = await setUp([createTrack()])
    await setKey(0, 2)
    retunes[0].fail()
    await settle()
    expect(failures.value).toEqual(['key'])

    /* Back to a key that works */
    await setKey(0, 0)
    expect(failures.value).toEqual([null])
    expect(sounds.value[0]).not.toBeNull()

    decodeAudioData.mockRejectedValue(new Error('not a sound'))
    await setTrack(0, createTrack({ transpose: 2 }))
    expect(failures.value).toEqual(['take'])
  })
})
