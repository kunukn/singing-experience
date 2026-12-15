import { describe, expect, test } from 'vitest'
import { toCircleScreen } from './circleOfFifthsScreen'

describe('circleOfFifthsScreen', () => {
  test.each([
    { phase: 'idle', mode: 'walk', screen: 'walkIdle' },
    { phase: 'idle', mode: 'explore', screen: 'exploreIdle' },
    /* A round keeps its screen even if the mode were to flip under it */
    { phase: 'walking', mode: 'explore', screen: 'walking' },
  ] as const)(
    'maps $phase in $mode mode to $screen',
    ({ phase, mode, screen }) => {
      expect(toCircleScreen(phase, mode)).toBe(screen)
    },
  )
})
