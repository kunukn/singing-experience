import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { EffectScope } from 'vue'
import { useStableSungLabel } from './useStableSungLabel'

const G2_MIDI = 43
const A2_MIDI = 45

let scope: EffectScope

beforeEach(() => {
  vi.useFakeTimers()
  scope = effectScope()
})

afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

function startSinging() {
  const sungMidi = ref<number | null>(null)
  const { stableSungLabel, stableSungCents } = scope.run(() =>
    useStableSungLabel({ sungMidi }),
  )!

  async function sing(midi: number | null) {
    sungMidi.value = midi
    await nextTick()
  }

  /* Two readings further apart than the 50 ms hold */
  async function hold(midi: number) {
    await sing(midi)
    vi.advanceTimersByTime(60)
    await sing(midi + 0.01)
  }

  const shown = () => [stableSungLabel.value, stableSungCents.value]

  return { sing, hold, shown }
}

describe('useStableSungLabel - cents', () => {
  test('should follow the pitch on the named note', async () => {
    const { sing, hold, shown } = startSinging()
    await hold(G2_MIDI)

    await sing(G2_MIDI + 0.2)

    expect(shown()).toEqual(['G2', 20])
  })

  test('should hide the cents while the name waits to change', async () => {
    const { sing, hold, shown } = startSinging()
    await hold(G2_MIDI)

    await sing(A2_MIDI + 0.03)

    expect(shown()).toEqual(['G2', null])
  })

  test('should measure from the new note once its name shows', async () => {
    const { hold, shown } = startSinging()
    await hold(G2_MIDI)

    await hold(A2_MIDI)

    expect(shown()).toEqual(['A2', 1])
  })
})
