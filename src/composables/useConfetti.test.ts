// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import confetti from 'canvas-confetti'
import { useConfetti } from './useConfetti'
import { useSettings } from './useSettings'

vi.mock('canvas-confetti', () => ({
  default: Object.assign(vi.fn(), {
    create: vi.fn(),
    reset: vi.fn(),
    shapeFromText: vi.fn(() => ({})),
  }),
}))

/* useConfetti registers onUnmounted, so it runs inside a component. */
function mountConfetti() {
  let effects!: ReturnType<typeof useConfetti>
  mount(
    defineComponent({
      setup() {
        effects = useConfetti()
        return () => null
      },
    }),
  )

  return effects
}

describe('useConfetti - celebrations setting', () => {
  const { isCelebrationsEnabled } = useSettings()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(confetti).mockClear()
    vi.mocked(confetti.reset).mockClear()
    isCelebrationsEnabled.value = true
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should fire every effect while celebrations are on', () => {
    const { fireConfetti, fireFireworks, fireMicroConfetti } = mountConfetti()

    fireConfetti()
    fireMicroConfetti()
    fireFireworks()

    expect(confetti).toHaveBeenCalled()
  })

  test('should fire nothing, fireworks shells included, while celebrations are off', () => {
    isCelebrationsEnabled.value = false
    const { fireConfetti, fireFireworks, fireMicroConfetti } = mountConfetti()

    fireConfetti()
    fireMicroConfetti()
    fireFireworks()
    vi.advanceTimersByTime(5000)

    expect(confetti).not.toHaveBeenCalled()
  })

  test('should stop a running fireworks show when celebrations are turned off', async () => {
    const { fireFireworks } = mountConfetti()
    fireFireworks()

    isCelebrationsEnabled.value = false
    await nextTick()
    vi.mocked(confetti).mockClear()
    vi.advanceTimersByTime(5000)

    expect(confetti.reset).toHaveBeenCalled()
    expect(confetti).not.toHaveBeenCalled()
  })
})
