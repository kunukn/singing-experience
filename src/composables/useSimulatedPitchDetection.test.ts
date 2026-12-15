// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from 'vitest'
import type { NoteName } from '@/utils/noteUtils'
import { useSimulatedPitchDetection } from './useSimulatedPitchDetection'

/* A steady A4 (no jitter, no cents) at the given clarity. start() runs the
 * first frame synchronously, so every ref is set before it returns. */
function startSimulatedA4(clarity: number) {
  const detection = useSimulatedPitchDetection({
    note: ref<NoteName>('A'),
    octave: ref(4),
    cents: ref(0),
    clarity: ref(clarity),
    jitter: ref(0),
  })
  detection.start()

  return detection
}

let running: ReturnType<typeof startSimulatedA4> | null = null

afterEach(() => {
  running?.stop()
  running = null
})

describe('useSimulatedPitchDetection', () => {
  test('reports A4 at 440 Hz for a clear voice', () => {
    running = startSimulatedA4(0.95)

    expect(running.isClean.value).toBe(true)
    expect(running.frequency.value).toBe(440)
    expect(running.noteInfo.value).toMatchObject({ note: 'A', octave: 4 })
  })

  /* As the real detector does: an unclear frame has a clarity but no pitch.
   * Before, the frequency stayed set and debug pages showed "196 Hz" beside
   * "Listening...". */
  test('reports no pitch, only the clarity, below the clarity threshold', () => {
    running = startSimulatedA4(0.5)

    expect(running.isClean.value).toBe(false)
    expect(running.clarity.value).toBe(0.5)
    expect(running.frequency.value).toBeNull()
    expect(running.noteInfo.value).toBeNull()
  })
})
