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
  SPEED_AS_SUNG,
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

function mockSavedSpots(saved: (SavedEffectsTake | null)[]) {
  vi.mocked(loadEffectsTake).mockImplementation(async (spot) => saved[spot])
}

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
    expect(saveEffectsTake).toHaveBeenCalledWith(0, take)

    store.clear()
    expect(store.take).toBeNull()
    expect(deleteSavedEffectsTake).toHaveBeenCalledExactlyOnceWith(0)
  })

  test('should save the trim when the handles move', async () => {
    const store = useVoiceEffectsStore()
    const take = createTake()
    store.setTake(take)
    await nextTick()

    store.trim = trim
    await nextTick()

    expect(saveEffectsTrim).toHaveBeenLastCalledWith(0, take, trim)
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
    expect(saveEffectsTrim).toHaveBeenLastCalledWith(0, newTake, null)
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
    mockSavedSpots([saved, null, null])
    const store = useVoiceEffectsStore()

    await store.restore()

    expect(store.take).toBe(saved.take)
    expect(store.trim).toEqual(trim)
  })

  test('should only restore once per page load', async () => {
    const store = useVoiceEffectsStore()

    await store.restore()
    const loadCount = vi.mocked(loadEffectsTake).mock.calls.length
    await store.restore()

    expect(loadEffectsTake).toHaveBeenCalledTimes(loadCount)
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
    vi.mocked(loadEffectsTake).mockImplementation((spot) =>
      spot === 0
        ? new Promise((resolve) => {
            finishLoading = resolve
          })
        : Promise.resolve(null),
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

describe('useVoiceEffectsStore - spots', () => {
  test('should keep one take only when recording again and again', () => {
    const store = useVoiceEffectsStore()

    store.setTake(createTake())
    store.setTake(createTake())

    expect(store.filledSpots).toEqual([true, false, false])
    expect(deleteSavedEffectsTake).not.toHaveBeenCalled()
    expect(
      vi.mocked(saveEffectsTake).mock.calls.every(([spot]) => spot === 0),
    ).toBe(true)
  })

  test('should put a new take in the picked spot and leave the others, trims and all', async () => {
    const store = useVoiceEffectsStore()
    const first = createTake()
    const second = createTake()
    store.setTake(first)
    store.trim = trim

    store.selectedSpot = 2
    expect(store.take).toBeNull()
    store.setTake(second)

    expect(store.take).toBe(second)
    expect(store.trim).toBeNull()
    expect(store.filledSpots).toEqual([true, false, true])
    store.selectedSpot = 0
    expect(store.take).toBe(first)
    expect(store.trim).toEqual(trim)
  })

  /* A file is checked while the singer may have moved on */
  test('should put a take in the spot it was meant for', () => {
    const store = useVoiceEffectsStore()
    const take = createTake()
    store.selectedSpot = 1

    store.setTake(take, 0)

    expect(store.filledSpots).toEqual([true, false, false])
  })

  test('should stay on a cleared spot, and go back to the first when none are left', () => {
    const store = useVoiceEffectsStore()
    store.setTake(createTake())
    store.selectedSpot = 2
    store.setTake(createTake())
    store.selectedSpot = 0

    store.clear()
    expect(store.selectedSpot).toBe(0)
    expect(store.filledSpots).toEqual([false, false, true])

    store.selectedSpot = 2
    store.clear()
    expect(store.selectedSpot).toBe(0)
  })

  test('should restore every spot and open the one picked last', async () => {
    const saved = [createTake(), createTake(), createTake()].map((take) => ({
      take,
      trim: null,
    }))
    mockSavedSpots(saved)
    localStorage.setItem('syng.voiceEffectsSpot', '1')
    const store = useVoiceEffectsStore()

    await store.restore()

    expect(store.filledSpots).toEqual([true, true, true])
    expect(store.take).toBe(saved[1].take)
  })

  test('should open a saved take when the spot picked last is empty', async () => {
    const saved = { take: createTake(), trim: null }
    mockSavedSpots([null, saved, null])
    const store = useVoiceEffectsStore()

    await store.restore()

    expect(store.take).toBe(saved.take)
  })

  test('should restore the other spots when a new take arrives first', async () => {
    const other = { take: createTake(), trim: null }
    mockSavedSpots([{ take: createTake(), trim }, other, null])
    const store = useVoiceEffectsStore()
    const newTake = createTake()

    const restoring = store.restore()
    store.setTake(newTake)
    await restoring

    expect(store.take).toBe(newTake)
    expect(store.filledSpots).toEqual([true, true, false])
  })

  test.each(['-1', '3', '0.5', 'two'])(
    'should pick the first spot for a stored spot of %s',
    (stored) => {
      localStorage.setItem('syng.voiceEffectsSpot', stored)

      expect(useVoiceEffectsStore().selectedSpot).toBe(0)
    },
  )
})

describe('useVoiceEffectsStore - keep both', () => {
  test('should bring back the old take with its trim and move the new one to a free spot', () => {
    const store = useVoiceEffectsStore()
    const oldTake = createTake()
    const newTake = createTake()
    const newTrim = { startMs: 0, endMs: 900 }
    store.setTake(oldTake)
    store.trim = trim
    store.setTake(newTake)
    store.trim = newTrim
    expect(store.canKeepBoth).toBe(true)

    store.keepBoth()

    expect(store.canKeepBoth).toBe(false)
    expect(store.selectedSpot).toBe(1)
    expect(store.take).toBe(newTake)
    expect(store.trim).toEqual(newTrim)
    expect(saveEffectsTake).toHaveBeenCalledWith(1, newTake)
    expect(saveEffectsTrim).toHaveBeenCalledWith(1, newTake, newTrim)
    expect(saveEffectsTake).toHaveBeenLastCalledWith(0, oldTake)
    expect(saveEffectsTrim).toHaveBeenLastCalledWith(0, oldTake, trim)
    store.selectedSpot = 0
    expect(store.take).toBe(oldTake)
    expect(store.trim).toEqual(trim)
  })

  test('should not be offered for a first take, nor on another spot', () => {
    const store = useVoiceEffectsStore()
    store.setTake(createTake())
    expect(store.canKeepBoth).toBe(false)

    store.setTake(createTake())
    store.selectedSpot = 1

    expect(store.canKeepBoth).toBe(false)
  })

  test('should not be offered when every spot is full', () => {
    const store = useVoiceEffectsStore()
    for (const spot of [0, 1, 2]) store.setTake(createTake(), spot)

    store.setTake(createTake())

    expect(store.canKeepBoth).toBe(false)
  })

  test('should not bring a take back once its spot is cleared', () => {
    const store = useVoiceEffectsStore()
    store.setTake(createTake())
    store.setTake(createTake())

    store.clear()

    expect(store.canKeepBoth).toBe(false)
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
    mockSavedSpots([{ take: createTake(), trim }, null, null])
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

    expect(saveEffectsTake).toHaveBeenCalledExactlyOnceWith(0, take)
    expect(saveEffectsTrim).toHaveBeenCalledExactlyOnceWith(0, take, trim)
  })
})

describe('useVoiceEffectsStore - Save recordings switched on', () => {
  test('should save the takes in every spot', async () => {
    isSaveRecordingsEnabled.value = false
    const store = useVoiceEffectsStore()
    const takes = [createTake(), createTake()]
    store.setTake(takes[0], 0)
    store.setTake(takes[1], 2)

    isSaveRecordingsEnabled.value = true
    await nextTick()

    expect(vi.mocked(saveEffectsTake).mock.calls).toEqual([
      [0, takes[0]],
      [2, takes[1]],
    ])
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
    store.fineTune = -32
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
    expect(reloaded.fineTune).toBe(-32)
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
    { key: 'syng.voiceEffectsFineTune', stored: '51' },
    { key: 'syng.voiceEffectsFineTune', stored: '1.5' },
    { key: 'syng.voiceEffectsRoom', stored: 'canyon' },
    { key: 'syng.voiceEffectsRoomAmount', stored: '55' },
    { key: 'syng.voiceEffectsSpeed', stored: '110' },
    { key: 'syng.voiceEffectsSpeed', stored: '400' },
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
      expect(store.fineTune).toBe(0)
      expect(store.speed).toBe(SPEED_AS_SUNG)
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

describe('useVoiceEffectsStore - copies from other programs', () => {
  test('should put a copy in the picked spot when it is empty', () => {
    const store = useVoiceEffectsStore()
    store.setTake(createTake())
    store.selectedSpot = 2
    const take = createTake()

    expect(store.addCopy({ take, trim })).toBe(true)

    expect(store.selectedSpot).toBe(2)
    expect(store.take).toBe(take)
    expect(store.trim).toEqual(trim)
    expect(saveEffectsTrim).toHaveBeenLastCalledWith(2, take, trim)
  })

  test('should never replace a recording', () => {
    const store = useVoiceEffectsStore()
    const first = createTake()
    store.setTake(first)

    store.addCopy({ take: createTake(), trim: null })
    expect(store.selectedSpot).toBe(1)
    store.addCopy({ take: createTake(), trim: null })
    const full = store.spots

    expect(store.addCopy({ take: createTake(), trim: null })).toBe(false)
    expect(store.spots).toBe(full)
    expect(full[0]?.take).toBe(first)
  })

  /* Another program may ask first, and the page waits for it to open the mic */
  test('should make a second restore wait for the first', async () => {
    const saved = { take: createTake(), trim: null }
    mockSavedSpots([null, null, saved])
    const store = useVoiceEffectsStore()

    void store.restore()
    await store.restore()

    expect(store.spots[2]).toEqual(saved)
    expect(loadEffectsTake).toHaveBeenCalledTimes(3)
  })
})
