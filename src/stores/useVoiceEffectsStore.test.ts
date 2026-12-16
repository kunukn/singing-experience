// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  deleteSavedEffectsTake,
  loadEffectsTake,
  saveEffectsTake,
  saveEffectsTrim,
  type SavedEffectsTake,
} from '@/components/voice-effects/effectsTakePersistence'
import {
  DEFAULT_AMOUNT,
  isUnchanged,
} from '@/components/voice-effects/voiceEffects'
import { DEFAULT_SAVE_RECORDINGS, useSettings } from '@/composables/useSettings'

import { useVoiceEffectsStore } from './useVoiceEffectsStore'

vi.mock('@/components/voice-effects/effectsTakePersistence', () => ({
  saveEffectsTake: vi.fn(),
  saveEffectsTrim: vi.fn(),
  loadEffectsTake: vi.fn(),
  deleteSavedEffectsTake: vi.fn(),
}))

const createTake = (): Take => ({
  blob: new Blob(['take']),
  mimeType: 'audio/webm',
  recordedAt: new Date(),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
})
const trim = { startMs: 200, endMs: 1400 }

const { isSaveRecordingsEnabled } = useSettings()

/* The setting is a module-level ref every store watches, so each test's store
 * is disposed afterwards: a store left over from an earlier test must not
 * react to the switch and make a later test pass. */
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  vi.mocked(saveEffectsTake).mockReset().mockResolvedValue()
  vi.mocked(saveEffectsTrim).mockReset().mockResolvedValue()
  vi.mocked(deleteSavedEffectsTake).mockReset().mockResolvedValue()
  vi.mocked(loadEffectsTake).mockReset().mockResolvedValue(null)
})

afterEach(() => {
  useVoiceEffectsStore().$dispose()
})

describe('useVoiceEffectsStore - take and trim', () => {
  test('should save a new take and delete it on clear', () => {
    const store = useVoiceEffectsStore()
    const take = createTake()

    store.setTake(take)
    expect(saveEffectsTake).toHaveBeenCalledWith(take)

    store.clear()
    expect(store.take).toBeNull()
    expect(deleteSavedEffectsTake).toHaveBeenCalledOnce()
  })

  test('should save the trim when the handles move', async () => {
    const store = useVoiceEffectsStore()
    const take = createTake()
    store.setTake(take)
    await nextTick()

    store.trim = trim
    await nextTick()

    expect(saveEffectsTrim).toHaveBeenLastCalledWith(take, trim)
  })

  test('should start a new take whole and forget the old trim', async () => {
    const store = useVoiceEffectsStore()
    store.setTake(createTake())
    store.trim = trim
    await nextTick()
    const newTake = createTake()

    store.setTake(newTake)
    await nextTick()

    expect(store.trim).toBeNull()
    expect(saveEffectsTrim).toHaveBeenLastCalledWith(newTake, null)
  })

  test('should keep the take in memory when saving never finishes', () => {
    vi.mocked(saveEffectsTake).mockReturnValue(new Promise(() => {}))
    const store = useVoiceEffectsStore()
    const take = createTake()

    store.setTake(take)

    expect(store.take).toBe(take)
  })

  test('should restore a saved take with its trim', async () => {
    const saved = { take: createTake(), trim }
    vi.mocked(loadEffectsTake).mockResolvedValue(saved)
    const store = useVoiceEffectsStore()

    await store.restore()

    expect(store.take).toBe(saved.take)
    expect(store.trim).toEqual(trim)
  })

  test('should only restore once per page load', async () => {
    const store = useVoiceEffectsStore()

    await store.restore()
    await store.restore()

    expect(loadEffectsTake).toHaveBeenCalledOnce()
  })

  test.each([
    {
      name: 'a new take',
      act: (store: ReturnType<typeof useVoiceEffectsStore>) =>
        store.setTake(createTake()),
    },
    {
      name: 'a clear',
      act: (store: ReturnType<typeof useVoiceEffectsStore>) => store.clear(),
    },
  ])('should not let a slow restore overwrite $name', async ({ act }) => {
    let finishLoading: (saved: SavedEffectsTake) => void = () => {}
    vi.mocked(loadEffectsTake).mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve
      }),
    )
    const store = useVoiceEffectsStore()
    const stale = createTake()

    const restoring = store.restore()
    act(store)
    finishLoading({ take: stale, trim })
    await restoring

    expect(store.take).not.toBe(stale)
    expect(store.trim).toBeNull()
  })
})

describe('useVoiceEffectsStore - Save recordings off', () => {
  beforeEach(() => {
    isSaveRecordingsEnabled.value = false
  })

  test('should keep a new take and its trim in memory only', async () => {
    const store = useVoiceEffectsStore()
    const take = createTake()

    store.setTake(take)
    store.trim = trim
    await nextTick()

    expect(store.take).toBe(take)
    expect(saveEffectsTake).not.toHaveBeenCalled()
    expect(saveEffectsTrim).not.toHaveBeenCalled()
  })

  test('should not bring back a saved take', async () => {
    vi.mocked(loadEffectsTake).mockResolvedValue({ take: createTake(), trim })
    const store = useVoiceEffectsStore()

    await store.restore()

    expect(store.take).toBeNull()
    expect(loadEffectsTake).not.toHaveBeenCalled()
  })

  test('should save the take on screen and its trim when switched back on', async () => {
    const store = useVoiceEffectsStore()
    const take = createTake()
    store.setTake(take)
    store.trim = trim
    await nextTick()

    isSaveRecordingsEnabled.value = true
    await nextTick()

    expect(saveEffectsTake).toHaveBeenCalledExactlyOnceWith(take)
    expect(saveEffectsTrim).toHaveBeenCalledExactlyOnceWith(take, trim)
  })
})

describe('useVoiceEffectsStore - effect settings', () => {
  /* Original with no room: the singer picks what to add */
  test('should start a new singer on the take as sung', () => {
    const store = useVoiceEffectsStore()

    expect(store.effect).toBe('original')
    expect(store.room).toBe('none')
    expect(isUnchanged(store.settings)).toBe(true)
  })

  test('should keep the effect, amount, autotune, key, cartoon voice and notes map for the next page load', async () => {
    const store = useVoiceEffectsStore()
    store.effect = 'robot'
    store.amount = 70
    store.room = 'shower'
    store.roomAmount = 40
    store.isAutotuneOn = true
    store.transpose = -3
    store.isCartoonOn = true
    store.isNotesMapOpen = true
    await nextTick()
    store.$dispose()

    setActivePinia(createPinia())
    const reloaded = useVoiceEffectsStore()

    expect(reloaded.effect).toBe('robot')
    expect(reloaded.amount).toBe(70)
    expect(reloaded.room).toBe('shower')
    expect(reloaded.roomAmount).toBe(40)
    expect(reloaded.isAutotuneOn).toBe(true)
    expect(reloaded.transpose).toBe(-3)
    expect(reloaded.isCartoonOn).toBe(true)
    expect(reloaded.isNotesMapOpen).toBe(true)
  })

  test('should keep the effect settings whatever Save recordings says', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceEffectsStore()
    store.effect = 'robot'
    await nextTick()
    store.$dispose()

    setActivePinia(createPinia())

    expect(useVoiceEffectsStore().effect).toBe('robot')
  })

  test.each([
    { key: 'syng.voiceEffectsEffect', stored: 'kazoo' },
    /* Chipmunk and Monster became quick buttons for the key */
    { key: 'syng.voiceEffectsEffect', stored: 'chipmunk' },
    /* Saved before the lowest step became 1 of 10 */
    { key: 'syng.voiceEffectsAmount', stored: '0' },
    { key: 'syng.voiceEffectsAmount', stored: '55' },
    { key: 'syng.voiceEffectsAmount', stored: '500' },
    { key: 'syng.voiceEffectsTranspose', stored: '13' },
    { key: 'syng.voiceEffectsTranspose', stored: '1.5' },
    { key: 'syng.voiceEffectsRoom', stored: 'canyon' },
    { key: 'syng.voiceEffectsRoomAmount', stored: '55' },
  ])(
    'should fall back to the default for a stored $key of $stored',
    ({ key, stored }) => {
      const fresh = useVoiceEffectsStore()
      const defaults = { effect: fresh.effect, room: fresh.room }
      fresh.$dispose()
      localStorage.setItem(key, stored)

      setActivePinia(createPinia())
      const store = useVoiceEffectsStore()

      expect(store.effect).toBe(defaults.effect)
      expect(store.amount).toBe(DEFAULT_AMOUNT)
      expect(store.room).toBe(defaults.room)
      expect(store.roomAmount).toBe(DEFAULT_AMOUNT)
      expect(store.transpose).toBe(0)
    },
  )

  /* Echo, Big hall and Shower were effects before they became rooms */
  test.each(['echo', 'hall', 'shower'])(
    'should move a stored effect of %s over to the room, with its amount',
    (stored) => {
      localStorage.setItem('syng.voiceEffectsEffect', stored)
      localStorage.setItem('syng.voiceEffectsAmount', '70')

      const store = useVoiceEffectsStore()

      expect(store.room).toBe(stored)
      expect(store.roomAmount).toBe(70)
      expect(store.effect).toBe('original')
      expect(store.amount).toBe(DEFAULT_AMOUNT)
    },
  )
})
