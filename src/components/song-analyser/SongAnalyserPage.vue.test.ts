// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { useVoiceTakeStore } from '@/stores/useVoiceTakeStore'
import type { TakeAnalysis } from './analyzeTake'
import type { RecorderStatus, Take } from './useVoiceRecorder'
import SongAnalyserDisplay from './SongAnalyserDisplay.vue'
import SongAnalyserPage from './SongAnalyserPage.vue'

const mocks = vi.hoisted(() => ({
  isGameActive: null as unknown,
  start: vi.fn(),
  cancel: vi.fn(),
  status: null as unknown,
  createUploadedTake: vi.fn(),
  isPlaybackQuietWhileMicOpen: false,
  deleteSavedTake: vi.fn(async () => {}),
}))

vi.mock('@/utils/microphoneStream', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/microphoneStream')>()),
  isPlaybackQuietWhileMicOpen: () => mocks.isPlaybackQuietWhileMicOpen,
}))

vi.mock('@/composables/useIdlePreview', () => ({
  useIdlePreview: (options: { isGameActive: unknown }) => {
    mocks.isGameActive = options.isGameActive

    return {
      previewFrequency: computed(() => 155.56),
      previewMidi: computed(() => 51),
      rawLevel: ref(0.05),
      rawPeakLevel: ref(0.2),
    }
  },
}))

vi.mock('./uploadedTake', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./uploadedTake')>()),
  createUploadedTake: mocks.createUploadedTake,
}))

vi.mock('./useVoiceRecorder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useVoiceRecorder')>()),
  useVoiceRecorder: () => ({
    status: (mocks.status = ref<RecorderStatus>('idle')),
    elapsedMs: ref(0),
    errorKey: ref(null),
    liveStream: ref(null),
    start: mocks.start,
    stop: vi.fn(),
    cancel: mocks.cancel,
  }),
}))

vi.mock('./takePersistence', () => ({
  loadTake: vi.fn(async () => null),
  saveTake: vi.fn(async () => {}),
  deleteSavedTake: mocks.deleteSavedTake,
}))

const TAKE: Take = {
  blob: new Blob(['take'], { type: 'audio/webm' }),
  mimeType: 'audio/webm',
  recordedAt: new Date(0),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
}

function isGameActive() {
  return (mocks.isGameActive as ComputedRef<boolean>).value
}

function mountPage() {
  return mount(SongAnalyserPage, {
    global: { stubs: { SongAnalyserDisplay: true } },
  })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  mocks.start.mockReset()
  mocks.cancel.mockReset()
  mocks.deleteSavedTake.mockClear()
  mocks.createUploadedTake.mockReset()
  mocks.isPlaybackQuietWhileMicOpen = false
})

describe('SongAnalyserPage preview', () => {
  test('should keep the mic closed until a saved take could have loaded', async () => {
    mountPage()

    expect(isGameActive()).toBe(true)

    await flushPromises()

    expect(isGameActive()).toBe(false)
  })

  test('should keep the mic closed while a take is shown', async () => {
    mountPage()
    await flushPromises()

    useVoiceTakeStore().setTake(TAKE)

    expect(isGameActive()).toBe(true)
  })

  async function recordAndReadPreviewClosed(options: { hasTake: boolean }) {
    let wasPreviewClosedAtStart: boolean | null = null
    mocks.start.mockImplementation(async () => {
      wasPreviewClosedAtStart = isGameActive()
      ;(mocks.status as Ref<RecorderStatus>).value = 'recording'
    })
    const wrapper = mountPage()
    await flushPromises()
    if (options.hasTake) useVoiceTakeStore().setTake(TAKE)

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('record')
    await flushPromises()

    expect(mocks.start).toHaveBeenCalledOnce()

    return {
      wasPreviewClosedAtStart,
      isPreviewClosedWhileRecording: isGameActive(),
    }
  }

  test('should close the preview before the recorder opens its mic on iOS', async () => {
    mocks.isPlaybackQuietWhileMicOpen = true

    const result = await recordAndReadPreviewClosed({ hasTake: false })

    expect(result).toEqual({
      wasPreviewClosedAtStart: true,
      isPreviewClosedWhileRecording: true,
    })
  })

  test('should keep an open preview open through the take elsewhere', async () => {
    const result = await recordAndReadPreviewClosed({ hasTake: false })

    expect(result).toEqual({
      wasPreviewClosedAtStart: false,
      isPreviewClosedWhileRecording: false,
    })
  })

  test('should keep a closed preview closed through the take elsewhere', async () => {
    const result = await recordAndReadPreviewClosed({ hasTake: true })

    expect(result).toEqual({
      wasPreviewClosedAtStart: true,
      isPreviewClosedWhileRecording: true,
    })
  })

  test('should bring the preview back when recording fails to start', async () => {
    mocks.start.mockResolvedValue(undefined)
    const wrapper = mountPage()
    await flushPromises()

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('record')
    await flushPromises()

    expect(isGameActive()).toBe(false)
  })
})

describe('SongAnalyserPage - opening a file', () => {
  const UPLOADED: Take = {
    ...TAKE,
    recordedAt: new Date(1),
    source: 'uploaded',
  }
  const file = new File(['song'], 'song.mp3', { type: 'audio/mpeg' })

  async function openFile() {
    const wrapper = mountPage()
    await flushPromises()

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('upload', file)
    await flushPromises()

    return wrapper
  }

  test('should show an opened file as the take', async () => {
    mocks.createUploadedTake.mockResolvedValue({ take: UPLOADED })

    await openFile()

    expect(mocks.createUploadedTake).toHaveBeenCalledWith(file)
    expect(useVoiceTakeStore().take).toEqual(UPLOADED)
  })

  test('should keep the current take when the file cannot be used', async () => {
    mocks.createUploadedTake.mockResolvedValue({
      errorKey: 'songAnalyser.upload.tooLong',
    })
    useVoiceTakeStore().setTake(TAKE)

    const wrapper = await openFile()

    expect(useVoiceTakeStore().take).toEqual(TAKE)
    expect(wrapper.getComponent(SongAnalyserDisplay).props('errorKey')).toBe(
      'songAnalyser.upload.tooLong',
    )
  })

  test('should clear the file error when recording starts', async () => {
    mocks.createUploadedTake.mockResolvedValue({
      errorKey: 'songAnalyser.upload.notAudio',
    })
    const wrapper = await openFile()

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('record')
    await flushPromises()

    expect(
      wrapper.getComponent(SongAnalyserDisplay).props('errorKey'),
    ).toBeNull()
  })

  /* Checking a file takes seconds: the singer may leave and come back */
  test('should open a file in the spot picked as it was chosen', async () => {
    mocks.createUploadedTake.mockImplementation(async () => {
      useVoiceTakeStore().selectedSpot = 2

      return { take: UPLOADED }
    })

    await openFile()

    expect(useVoiceTakeStore().filledSpots).toEqual([true, false, false])
  })

  test('should not replace a recording started while the file was checked', async () => {
    mocks.createUploadedTake.mockImplementation(async () => {
      ;(mocks.status as Ref<RecorderStatus>).value = 'recording'

      return { take: UPLOADED }
    })

    await openFile()

    expect(useVoiceTakeStore().take).toBeNull()
  })
})

describe('SongAnalyserPage - recording again', () => {
  const ANALYSIS = { notes: [] } as unknown as TakeAnalysis

  async function recordAgain() {
    mocks.start.mockImplementation(async () => {
      ;(mocks.status as Ref<RecorderStatus>).value = 'recording'
    })
    const wrapper = mountPage()
    await flushPromises()
    useVoiceTakeStore().setTake(TAKE)
    useVoiceTakeStore().setAnalysis(ANALYSIS)

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('record')
    await flushPromises()

    return wrapper
  }

  test('should keep the old take, its results and its saved copy while recording', async () => {
    await recordAgain()

    expect(useVoiceTakeStore().take).toEqual(TAKE)
    expect(useVoiceTakeStore().analysis).toBe(ANALYSIS)
    expect(mocks.deleteSavedTake).not.toHaveBeenCalled()
  })

  test('should hand Keep old take to the recorder', async () => {
    const wrapper = await recordAgain()

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('cancel')

    expect(mocks.cancel).toHaveBeenCalledOnce()
    expect(useVoiceTakeStore().take).toEqual(TAKE)
  })

  test('should keep the old take when recording fails to start', async () => {
    mocks.start.mockResolvedValue(undefined)
    const wrapper = mountPage()
    await flushPromises()
    useVoiceTakeStore().setTake(TAKE)

    wrapper.getComponent(SongAnalyserDisplay).vm.$emit('record')
    await flushPromises()

    expect(useVoiceTakeStore().take).toEqual(TAKE)
  })
})
