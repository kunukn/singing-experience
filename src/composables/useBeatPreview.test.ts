// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, type EffectScope, nextTick, ref } from 'vue'

import {
  fakeAudio,
  FakeAudioContext,
  resetFakeAudio,
} from '@/utils/fakeAudio.mock'
import { NO_BEAT } from '@/utils/tempo'
import { useBeatPreview } from './useBeatPreview'

/* About a frame */
const STEP_SECONDS = 0.02

let scope: EffectScope

function setUp(startBpm: number, beatsPerBar = 4) {
  const bpm = ref(startBpm)
  scope = effectScope()
  const preview = scope.run(() => useBeatPreview(() => bpm.value, beatsPerBar))!

  return { bpm, preview }
}

/* Lets the audio clock and the frames run on together */
async function pass(seconds: number) {
  const end = fakeAudio.clock + seconds
  while (fakeAudio.clock < end) {
    fakeAudio.clock += STEP_SECONDS
    await vi.advanceTimersByTimeAsync(STEP_SECONDS * 1000)
  }
}

const tickTimes = () => fakeAudio.oscillators.map(({ startedAt }) => startedAt)
const gaps = () =>
  tickTimes()
    .slice(1)
    .map((time, i) => time - tickTimes()[i])
const isSilent = () =>
  fakeAudio.contexts.every(({ state }) => state === 'closed')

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

describe('useBeatPreview', () => {
  test('should tick evenly at the exact tempo', async () => {
    const { preview } = setUp(95)

    preview.start()
    await pass(3)

    expect(gaps().length).toBeGreaterThan(3)
    /* 60 seconds / 95 beats */
    for (const gap of gaps()) expect(gap).toBeCloseTo(0.6316, 4)
  })

  test('should follow a new tempo from the next tick', async () => {
    const { bpm, preview } = setUp(60)
    preview.start()
    await pass(1.3)
    const before = tickTimes().length

    bpm.value = 120
    await pass(1)

    expect(gaps()[before - 1]).toBeCloseTo(0.5)
    expect(fakeAudio.contexts).toHaveLength(1)
  })

  test('should not tick in the past when the tempo jumps up', async () => {
    const { bpm, preview } = setUp(40)
    preview.start()
    /* Over a second into a beat of 1.5 s; at 200 BPM the next is long due */
    await pass(1.2)
    const before = tickTimes().length
    const jumpedAt = fakeAudio.clock

    bpm.value = 200
    await pass(0.05)

    expect(tickTimes()).toHaveLength(before + 1)
    expect(tickTimes().at(-1)).toBeGreaterThanOrEqual(jumpedAt)
  })

  test.each([
    { beatsPerBar: 4, counted: [1, 2, 3, 4, 1] },
    /* 6/8, with the BPM counting dotted quarters */
    { beatsPerBar: 2, counted: [1, 2, 1, 2, 1] },
  ])('should count $beatsPerBar beats and start over', async (bar) => {
    const { preview } = setUp(120, bar.beatsPerBar)
    preview.start()

    const shown: (number | null)[] = []
    /* Half a beat in, then once a beat */
    await pass(0.35)
    for (let i = 0; i < 5; i++) {
      shown.push(preview.beat.value)
      await pass(0.5)
    }

    expect(shown).toEqual(bar.counted)
  })

  test('should start on beat 1 again after a stop', async () => {
    const { preview } = setUp(120)
    preview.start()
    await pass(0.8)
    preview.stop()
    expect([preview.isPlaying.value, preview.beat.value]).toEqual([false, null])
    expect(isSilent()).toBe(true)

    preview.start()
    await pass(0.35)

    expect(preview.beat.value).toBe(1)
  })

  test('should stop when the beat is switched off', async () => {
    const { bpm, preview } = setUp(120)
    preview.start()
    await pass(0.5)

    bpm.value = NO_BEAT
    await nextTick()

    expect(preview.isPlaying.value).toBe(false)
    expect(isSilent()).toBe(true)
  })

  test('should not start without a tempo', () => {
    const { preview } = setUp(NO_BEAT)

    preview.start()

    expect(preview.isPlaying.value).toBe(false)
    expect(fakeAudio.contexts).toHaveLength(0)
  })

  test('should stop when a call takes over the sound', async () => {
    const { preview } = setUp(120)
    preview.start()
    await pass(0.5)

    fakeAudio.contexts[0].setState('interrupted')

    expect(preview.isPlaying.value).toBe(false)
  })

  test('should go silent when the page is left', async () => {
    const { preview } = setUp(120)
    preview.start()
    await pass(0.5)

    scope.stop()

    expect(isSilent()).toBe(true)
  })
})
