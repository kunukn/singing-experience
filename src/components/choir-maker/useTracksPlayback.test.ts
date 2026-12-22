// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, type EffectScope, nextTick, shallowRef } from 'vue'

import {
  createFakeBuffer,
  fakeAudio,
  FakeAudioContext,
  resetFakeAudio,
} from '@/utils/fakeAudio.mock'
import { DEFAULT_TRACK_SETTINGS } from './tracks'
import { NUDGE_MS } from './trackTiming'
import type { MixTrack } from './mixDown'
import {
  DEFAULT_MIX_ROOM,
  type MixRoomSettings,
  roomTailSeconds,
} from './mixRoom'
import type { PlayedTracks } from './useTracksAtSpeed'
import { useTracksPlayback } from './useTracksPlayback'

const createMixTrack = (
  seconds: number,
  settings: Partial<MixTrack> = {},
): MixTrack => ({
  ...DEFAULT_TRACK_SETTINGS,
  buffer: createFakeBuffer(seconds),
  ...settings,
})

let scope: EffectScope

function setUp(
  tracks: (MixTrack | null)[],
  roomSettings: MixRoomSettings = DEFAULT_MIX_ROOM,
) {
  const current = shallowRef<readonly (MixTrack | null)[]>(tracks)
  const room = shallowRef(roomSettings)
  scope = effectScope()
  const playback = scope.run(() =>
    useTracksPlayback(
      () => current.value,
      () => room.value,
    ),
  )!

  return {
    playback,
    room,
    async change(slot: number, changes: Partial<MixTrack>) {
      current.value = current.value.with(slot, {
        ...current.value[slot]!,
        ...changes,
      })
      await nextTick()
    },
    async remove(slot: number) {
      current.value = current.value.with(slot, null)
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

describe('useTracksPlayback', () => {
  test('should start every track at its own place on one clock', async () => {
    const { playback } = setUp([
      createMixTrack(5),
      createMixTrack(5, { offsetMs: 1500 }),
      createMixTrack(5, {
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

  test('should start each part of a split track at its own place', async () => {
    const { playback } = setUp([
      createMixTrack(6, {
        offsetMs: 1000,
        splits: [
          { takeMs: 2000, shiftMs: -500 },
          { takeMs: 4000, shiftMs: 1500 },
        ],
      }),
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
      { startedAt: 11, offset: 0, duration: 1.5 },
      { startedAt: 12.5, offset: 2, duration: 2 },
      { startedAt: 16, offset: 4, duration: 2 },
    ])
  })

  test('should skip the parts before the playhead', async () => {
    const { playback } = setUp([
      createMixTrack(5, { splits: [{ takeMs: 2000, shiftMs: 1000 }] }),
    ])
    playback.seekTo(4000)

    playback.play()
    await flushPromises()

    expect(sounding()).toHaveLength(1)
    expect(sounding()[0]).toMatchObject({ offset: 3, duration: 2 })
  })

  test('should stop every part when one is moved while playing', async () => {
    const { playback, change } = setUp([
      createMixTrack(5, { splits: [{ takeMs: 2000, shiftMs: 1000 }] }),
    ])
    playback.play()
    await flushPromises()
    const before = sounding()

    await change(0, { splits: [{ takeMs: 2000, shiftMs: 1010 }] })

    expect(before.every((source) => source.isStopped)).toBe(true)
    expect(sounding().map(({ startedAt }) => startedAt)).toEqual([0, 3.01])
  })

  /* In floating point, a start time minus the same time can land just below 0 */
  test('should play a track wherever it is moved to', async () => {
    const tracks = Array.from({ length: 100 }, (_, nudges) =>
      createMixTrack(1, { offsetMs: nudges * NUDGE_MS }),
    )
    const { playback } = setUp(tracks)
    fakeAudio.clock = 10.1

    playback.play()
    await flushPromises()

    expect(sounding()).toHaveLength(tracks.length)
  })

  test('should start partway through after a seek, still in time', async () => {
    const { playback } = setUp([
      createMixTrack(5),
      createMixTrack(5, { offsetMs: 3000 }),
      createMixTrack(1),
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
      createMixTrack(5),
      createMixTrack(5, { isOn: false }),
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
    const { playback, change } = setUp([createMixTrack(5), createMixTrack(5)])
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
    const { playback } = setUp([createMixTrack(2), createMixTrack(1)])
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

  test('should let the room ring out with the playhead at the end', async () => {
    const hall: MixRoomSettings = { room: 'hall', roomAmount: 100 }
    const { playback } = setUp([createMixTrack(2)], hall)
    playback.play()
    await flushPromises()

    fakeAudio.clock = 2 + roomTailSeconds(hall) - 0.1
    await passFrame()
    expect(playback.isPlaying.value).toBe(true)
    expect(playback.positionMs.value).toBe(2000)

    fakeAudio.clock += 0.2
    await passFrame()
    expect(playback.isPlaying.value).toBe(false)
    expect(playback.positionMs.value).toBe(0)
  })

  test('should start over after a pause while the room rings', async () => {
    const { playback } = setUp([createMixTrack(2)], {
      room: 'hall',
      roomAmount: 100,
    })
    playback.play()
    await flushPromises()
    fakeAudio.clock = 2.5
    playback.pause()
    expect(playback.positionMs.value).toBe(2000)

    playback.play()
    await flushPromises()

    expect(sounding()[0]).toMatchObject({ startedAt: 2.5, offset: 0 })
  })

  test('should change room without restarting the tracks', async () => {
    const { playback, room } = setUp([createMixTrack(5)])
    playback.play()
    await flushPromises()

    room.value = { room: 'echo', roomAmount: 50 }
    await nextTick()

    expect(sounding()).toEqual([fakeAudio.sources[0]])
    expect(fakeAudio.contexts).toHaveLength(1)
    expect(playback.isPlaying.value).toBe(true)
  })

  describe('at another speed', () => {
    /* A 4-second track, and how it is heard: twice as long at half speed */
    const heardAt = (speed: number): PlayedTracks => ({
      speed,
      tracks: [createMixTrack(4 / speed)],
    })

    function setUpAt(speed: number) {
      const tracks = [createMixTrack(4)]
      const played = shallowRef(heardAt(speed))
      scope = effectScope()
      const playback = scope.run(() =>
        useTracksPlayback(
          () => tracks,
          undefined,
          () => played.value,
        ),
      )!

      return { playback, played }
    }

    test('should move the playhead slower and still reach the end', async () => {
      const { playback } = setUpAt(0.5)
      playback.seekTo(1000)
      playback.play()
      await flushPromises()
      expect(sounding()[0]).toMatchObject({ offset: 2, duration: 6 })

      fakeAudio.clock = 4
      await passFrame()
      expect(playback.positionMs.value).toBe(3000)
      expect(playback.endMs.value).toBe(4000)

      fakeAudio.clock = 6.1
      await passFrame()
      expect(playback.isPlaying.value).toBe(false)
    })

    test('should go on from the same moment when the speed changes', async () => {
      const { playback, played } = setUpAt(1)
      playback.play()
      await flushPromises()
      fakeAudio.clock = 2

      played.value = heardAt(0.5)
      await nextTick()

      expect(playback.positionMs.value).toBe(2000)
      expect(sounding()).toHaveLength(1)
      expect(sounding()[0]).toMatchObject({ startedAt: 2, offset: 4 })

      fakeAudio.clock = 4
      await passFrame()
      expect(playback.positionMs.value).toBe(3000)
    })
  })

  test('should pause and go on from the same place', async () => {
    const { playback } = setUp([createMixTrack(5)])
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

  test('should play one track alone, even a switched-off one', async () => {
    const { playback } = setUp([
      createMixTrack(5),
      createMixTrack(4, { isOn: false }),
      createMixTrack(3),
    ])

    playback.playOnly(1)
    await flushPromises()

    expect(heard().map(({ duration }) => duration)).toEqual([4])
  })

  test.each([
    { given: 'before its sound', playhead: 500, startsAt: 1000 },
    { given: 'in its sound', playhead: 2000, startsAt: 2000 },
    { given: 'after its sound', playhead: 4500, startsAt: 1000 },
  ])(
    'should start a track alone at $startsAt ms with the playhead $given',
    async ({ playhead, startsAt }) => {
      const { playback } = setUp([
        createMixTrack(5),
        createMixTrack(2, { offsetMs: 1000 }),
      ])
      playback.seekTo(playhead)

      playback.playOnly(1)
      await flushPromises()

      expect(playback.positionMs.value).toBe(startsAt)
      expect(heard()).toHaveLength(1)
      expect(heard()[0]).toMatchObject({
        startedAt: 0,
        offset: (startsAt - 1000) / 1000,
      })
    },
  )

  test('should go from all to one and back without a restart', async () => {
    const { playback } = setUp([createMixTrack(5), createMixTrack(5)])
    playback.play()
    await flushPromises()
    fakeAudio.clock = 2

    playback.playOnly(1)
    await flushPromises()
    expect(heard()).toEqual([fakeAudio.sources[1]])

    playback.play()
    await flushPromises()
    expect(heard()).toHaveLength(2)
    expect(fakeAudio.sources).toHaveLength(2)
    expect(fakeAudio.contexts).toHaveLength(1)

    await passFrame()
    expect(playback.positionMs.value).toBe(2000)
  })

  test('should stop where a track playing alone ends', async () => {
    const { playback } = setUp([createMixTrack(5), createMixTrack(2)])
    playback.playOnly(1)
    await flushPromises()

    fakeAudio.clock = 2.1
    await passFrame()
    expect(playback.isPlaying.value).toBe(false)
    expect(playback.positionMs.value).toBe(0)

    playback.play()
    await flushPromises()
    expect(heard()).toHaveLength(2)
  })

  test('should play all tracks after one alone was paused', async () => {
    const { playback } = setUp([createMixTrack(5), createMixTrack(5)])
    playback.playOnly(1)
    await flushPromises()
    fakeAudio.clock = 2
    playback.pause()
    expect(playback.soloSlot.value).toBeNull()

    playback.play()
    await flushPromises()

    expect(heard().map(({ offset }) => offset)).toEqual([2, 2])
  })

  test('should pause when the track playing alone is removed', async () => {
    const { playback, remove } = setUp([createMixTrack(5), createMixTrack(5)])
    playback.playOnly(1)
    await flushPromises()

    await remove(1)

    expect(playback.isPlaying.value).toBe(false)
    expect(sounding()).toHaveLength(0)
  })

  test('should show as paused when a call takes the sound', async () => {
    const { playback } = setUp([createMixTrack(5)])
    playback.play()
    await flushPromises()

    fakeAudio.contexts[0].setState('interrupted')

    expect(playback.isPlaying.value).toBe(false)
  })

  test('should close its context after the fade', async () => {
    const { playback } = setUp([createMixTrack(5)])
    playback.play()
    await flushPromises()

    playback.pause()
    expect(fakeAudio.contexts[0].state).toBe('running')

    vi.advanceTimersByTime(100)
    expect(fakeAudio.contexts[0].state).toBe('closed')
  })
})
