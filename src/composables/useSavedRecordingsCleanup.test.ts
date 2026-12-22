// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, type EffectScope } from 'vue'

import { deleteSavedPitchTake } from '@/components/pitch-detector/pitchTakePersistence'
import { deleteAllSavedTakes } from '@/components/song-analyser/takePersistence'
import { deleteAllSavedEffectsTakes } from '@/components/voice-effects/effectsTakePersistence'
import { deleteAllSavedTracks } from '@/components/choir-maker/tracksPersistence'

import { DEFAULT_SAVE_RECORDINGS, useSettings } from './useSettings'
import { useSavedRecordingsCleanup } from './useSavedRecordingsCleanup'

vi.mock('@/components/song-analyser/takePersistence', () => ({
  deleteAllSavedTakes: vi.fn(),
}))
vi.mock('@/components/pitch-detector/pitchTakePersistence', () => ({
  deleteSavedPitchTake: vi.fn(),
}))
vi.mock('@/components/voice-effects/effectsTakePersistence', () => ({
  deleteAllSavedEffectsTakes: vi.fn(),
}))
vi.mock('@/components/choir-maker/tracksPersistence', () => ({
  deleteAllSavedTracks: vi.fn(),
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
  vi.mocked(deleteAllSavedTakes).mockReset().mockResolvedValue()
  vi.mocked(deleteSavedPitchTake).mockReset().mockResolvedValue()
  vi.mocked(deleteAllSavedEffectsTakes).mockReset().mockResolvedValue()
  vi.mocked(deleteAllSavedTracks).mockReset().mockResolvedValue()
})

afterEach(() => {
  scope?.stop()
  scope = null
})

describe('useSavedRecordingsCleanup', () => {
  test('should leave saved recordings alone while saving is on', async () => {
    startApp()
    await nextTick()

    expect(deleteAllSavedTakes).not.toHaveBeenCalled()
    expect(deleteSavedPitchTake).not.toHaveBeenCalled()
    expect(deleteAllSavedEffectsTakes).not.toHaveBeenCalled()
    expect(deleteAllSavedTracks).not.toHaveBeenCalled()
  })

  test('should delete every saved recording when the app starts with saving off', () => {
    isSaveRecordingsEnabled.value = false

    startApp()

    expect(deleteAllSavedTakes).toHaveBeenCalledOnce()
    expect(deleteSavedPitchTake).toHaveBeenCalledOnce()
    expect(deleteAllSavedEffectsTakes).toHaveBeenCalledOnce()
    expect(deleteAllSavedTracks).toHaveBeenCalledOnce()
  })

  test('should delete every saved recording when switched off, with no program open', async () => {
    startApp()

    isSaveRecordingsEnabled.value = false
    await nextTick()

    expect(deleteAllSavedTakes).toHaveBeenCalledOnce()
    expect(deleteSavedPitchTake).toHaveBeenCalledOnce()
    expect(deleteAllSavedEffectsTakes).toHaveBeenCalledOnce()
    expect(deleteAllSavedTracks).toHaveBeenCalledOnce()
  })
})
