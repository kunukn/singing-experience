import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { READOUT_SAMPLE_MS, useSampledReadout } from './useSampledReadout'

describe('useSampledReadout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should show an onset at once, hold frames inside a sample, and land on the last one', async () => {
    const live = ref<number | null>(null)
    const shown = useSampledReadout(live)

    live.value = 440
    await nextTick()
    expect(shown.value).toBe(440)

    /* Frames inside one sample don't reach the screen yet */
    live.value = 441
    await nextTick()
    live.value = 442
    await nextTick()
    expect(shown.value).toBe(440)

    /* The singer stops: silence must not stay stuck behind the last pitch */
    live.value = null
    await nextTick()
    await vi.advanceTimersByTimeAsync(READOUT_SAMPLE_MS)
    expect(shown.value).toBeNull()
  })
})
