// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

/* The default is read from the device once, at module load, so each test
 * stubs matchMedia and then imports a fresh copy of the module. */
async function loadSettings({ prefersReducedMotion = false } = {}) {
  /* A whole MediaQueryList, not just `matches`: anything loaded with the
   * module that listens for changes would otherwise throw. */
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches:
      query === '(prefers-reduced-motion: reduce)' && prefersReducedMotion,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
  vi.resetModules()
  const { useSettings } = await import('./useSettings')

  return useSettings()
}

describe('useSettings - celebrations', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('should start on for a new singer', async () => {
    const { isCelebrationsEnabled } = await loadSettings()

    expect(isCelebrationsEnabled.value).toBe(true)
  })

  test('should start off when the device asks for reduced motion', async () => {
    const { isCelebrationsEnabled } = await loadSettings({
      prefersReducedMotion: true,
    })

    expect(isCelebrationsEnabled.value).toBe(false)
  })

  test('should keep following the device until the singer flips the switch', async () => {
    await loadSettings()

    const { isCelebrationsEnabled } = await loadSettings({
      prefersReducedMotion: true,
    })

    expect(isCelebrationsEnabled.value).toBe(false)
  })

  test("should keep the singer's choice over the device's setting", async () => {
    const first = await loadSettings({ prefersReducedMotion: true })
    first.isCelebrationsEnabled.value = true

    const { isCelebrationsEnabled } = await loadSettings({
      prefersReducedMotion: true,
    })

    expect(isCelebrationsEnabled.value).toBe(true)
  })
})

describe('useSettings - playback volume', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('should start at full volume for a new singer', async () => {
    const { playbackVolume } = await loadSettings()

    expect(playbackVolume.value).toBe(1)
  })

  /* 0 is a real choice: a singer who turned the sound off keeps it off */
  test.each([0.4, 0])(
    'should keep a stored volume of %s after a reload',
    async (stored) => {
      localStorage.setItem('syng.playbackVolume', String(stored))

      const { playbackVolume } = await loadSettings()

      expect(playbackVolume.value).toBe(stored)
    },
  )

  test.each(['-1', '5', 'loud'])(
    'should heal a stored volume of "%s" back to full',
    async (stored) => {
      localStorage.setItem('syng.playbackVolume', stored)

      const { playbackVolume } = await loadSettings()

      expect(playbackVolume.value).toBe(1)
    },
  )
})
