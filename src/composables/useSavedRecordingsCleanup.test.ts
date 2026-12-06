import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, type EffectScope } from 'vue'

import { deleteSavedPitchTake } from '@/components/pitch-detector/pitchTakePersistence'
import { deleteSavedTake } from '@/components/song-analyser/takePersistence'

import { DEFAULT_SAVE_RECORDINGS, useSettings } from './useSettings'
import { useSavedRecordingsCleanup } from './useSavedRecordingsCleanup'

vi.mock('@/components/song-analyser/takePersistence', () => ({
  deleteSavedTake: vi.fn(),
}))
vi.mock('@/components/pitch-detector/pitchTakePersistence', () => ({
  deleteSavedPitchTake: vi.fn(),
}))

const { isSaveRecordingsEnabled } = useSettings()
let scope: EffectScope | null = null

/* Runs the cleanup the way App.vue does: once, with no program open, so no
 * take store exists. */
function startApp() {
  scope = effectScope()
  scope.run(() => useSavedRecordingsCleanup())
}

beforeEach(() => {
  isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  vi.mocked(deleteSavedTake).mockReset().mockResolvedValue()
  vi.mocked(deleteSavedPitchTake).mockReset().mockResolvedValue()
})

afterEach(() => {
  scope?.stop()
  scope = null
})

describe('useSavedRecordingsCleanup', () => {
  test('should leave saved recordings alone while saving is on', async () => {
    startApp()
    await nextTick()

    expect(deleteSavedTake).not.toHaveBeenCalled()
    expect(deleteSavedPitchTake).not.toHaveBeenCalled()
  })

  test('should delete both saved recordings when the app starts with saving off', () => {
    isSaveRecordingsEnabled.value = false

    startApp()

    expect(deleteSavedTake).toHaveBeenCalledOnce()
    expect(deleteSavedPitchTake).toHaveBeenCalledOnce()
  })

  test('should delete both saved recordings when switched off, with neither program open', async () => {
    startApp()

    isSaveRecordingsEnabled.value = false
    await nextTick()

    expect(deleteSavedTake).toHaveBeenCalledOnce()
    expect(deleteSavedPitchTake).toHaveBeenCalledOnce()
  })
})
