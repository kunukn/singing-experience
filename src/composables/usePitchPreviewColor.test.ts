// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { useDarkMode } from './useDarkMode'
import { usePitchPreviewColor } from './usePitchPreviewColor'

/* Pulls r, g, b and alpha out of an "rgba(r, g, b, a)" string. */
function parseRgba(color: string) {
  const [r, g, b, alpha] = color.match(/[\d.]+/g)!.map(Number)

  return { r, g, b, alpha }
}

describe('usePitchPreviewColor', () => {
  beforeEach(() => {
    localStorage.clear()
    /* The theme is a module-level ref, which clearing storage does not reset:
     * put it back to light through its own toggle. */
    const { isDark, toggleDark } = useDarkMode()
    if (isDark.value) toggleDark()
  })

  test('applies the requested opacity, opaque by default', () => {
    const { colorForCents } = usePitchPreviewColor()

    expect(parseRgba(colorForCents(0, 0.25)).alpha).toBe(0.25)
    expect(parseRgba(colorForCents(0)).alpha).toBe(1)
  })

  test('switches shade with the theme', () => {
    const { colorForCents } = usePitchPreviewColor()
    const { toggleDark } = useDarkMode()

    const light = colorForCents(0)
    toggleDark()

    expect(colorForCents(0)).not.toBe(light)
  })
})
