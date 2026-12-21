// @vitest-environment happy-dom
import { TUNING_HOLD_MS } from '@/utils/tuningHold'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope } from 'vue'
import { useNoteTuning } from './useNoteTuning'

function setup(sungMidi: number) {
  const onHeld = vi.fn(() => 'exact' as const)
  const scope = effectScope()
  const tuning = scope.run(() => useNoteTuning({ sungMidi, onHeld }))!

  return { onHeld, tuning, scope }
}

describe('useNoteTuning', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test('should report a held note once, as the nearest semitone', () => {
    const { onHeld, tuning, scope } = setup(48.3) // C3, 30 cents sharp

    tuning.start()
    vi.advanceTimersByTime(TUNING_HOLD_MS * 3)

    expect(onHeld.mock.calls).toEqual([[48]])
    expect(tuning.isTuning.value).toBe(false)
    scope.stop()
  })

  test('should show the confirmation for a while, then clear it', () => {
    const { tuning, scope } = setup(48)

    tuning.start()
    vi.advanceTimersByTime(TUNING_HOLD_MS + 200)
    expect(tuning.lastReach.value).toBe('exact')

    vi.advanceTimersByTime(10_000)
    expect(tuning.lastReach.value).toBeNull()
    scope.stop()
  })

  test('should report nothing after cancel', () => {
    const { onHeld, tuning, scope } = setup(48)

    tuning.start()
    vi.advanceTimersByTime(TUNING_HOLD_MS / 2)
    tuning.cancel()
    vi.advanceTimersByTime(TUNING_HOLD_MS * 2)

    expect(onHeld).not.toHaveBeenCalled()
    expect(tuning.lastReach.value).toBeNull()
    scope.stop()
  })
})
