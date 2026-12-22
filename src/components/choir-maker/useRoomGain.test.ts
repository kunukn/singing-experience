// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, type EffectScope, nextTick, shallowRef } from 'vue'

import { createFakeBuffer } from '@/utils/fakeAudio.mock'
import type { MixTrack } from './mixDown'
import type { MixRoomSettings } from './mixRoom'
import { DEFAULT_TRACK_SETTINGS } from './tracks'
import { useRoomGain } from './useRoomGain'

/* Each render asked for, waiting for the test to say how loud it came out */
let renders: ((peak: number) => void)[] = []

vi.mock('@/components/voice-effects/renderEffect', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/components/voice-effects/renderEffect')
  >()),
  renderRoom: () =>
    new Promise((resolve) => {
      renders.push((peak) => resolve(new Float32Array([0, peak, 0])))
    }),
}))

/* Longer than any wait for a slider to rest */
const SETTLED_MS = 1000

let scope: EffectScope

async function setUp(settings: MixRoomSettings) {
  const tracks: MixTrack[] = [
    { ...DEFAULT_TRACK_SETTINGS, buffer: createFakeBuffer(1) },
  ]
  const room = shallowRef(settings)
  scope = effectScope()
  const gain = scope.run(() =>
    useRoomGain(
      () => tracks,
      () => room.value,
    ),
  )!
  await vi.advanceTimersByTimeAsync(SETTLED_MS)

  return {
    gain,
    async pick(newSettings: MixRoomSettings) {
      room.value = newSettings
      await nextTick()
      await vi.advanceTimersByTimeAsync(SETTLED_MS)
    },
  }
}

beforeEach(() => {
  renders = []
  vi.useFakeTimers()
})

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

describe('useRoomGain', () => {
  test('should turn down a room that comes out too loud, and only that', async () => {
    const { gain, pick } = await setUp({ room: 'echo', roomAmount: 100 })
    renders[0](2)
    await flushPromises()
    expect(2 * gain.value).toBeLessThan(1)
    expect(2 * gain.value).toBeGreaterThan(0.8)

    await pick({ room: 'shower', roomAmount: 10 })
    renders[1](0.5)
    await flushPromises()
    expect(gain.value).toBe(1)
  })

  test('should go by the room picked last when an older one is measured late', async () => {
    const { gain, pick } = await setUp({ room: 'echo', roomAmount: 100 })
    await pick({ room: 'shower', roomAmount: 10 })
    renders[1](0.5)
    await flushPromises()

    renders[0](2)
    await flushPromises()

    expect(gain.value).toBe(1)
  })

  test('should be back to full once there is no room, without a render', async () => {
    const { gain, pick } = await setUp({ room: 'echo', roomAmount: 100 })
    renders[0](2)
    await flushPromises()

    await pick({ room: 'none', roomAmount: 100 })

    expect(gain.value).toBe(1)
    expect(renders).toHaveLength(1)
  })
})
