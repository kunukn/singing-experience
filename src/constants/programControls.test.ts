import { describe, expect, test } from 'vitest'
import { programControls } from './programControls'

describe('program controls', () => {
  /* One icon, one meaning: the help lists toggles by icon, and two toggles
   * sharing one (Key hints and Voice types were both an eye) can't be told
   * apart there or side by side in a toolbar */
  test('should give every toggle its own icon', () => {
    const keysByIcon = Map.groupBy(
      Object.entries(programControls),
      ([, control]) => control.icon,
    )
    const shared = [...keysByIcon.values()]
      .filter((entries) => entries.length > 1)
      .map((entries) => entries.map(([key]) => key))

    expect(shared).toEqual([])
  })
})
