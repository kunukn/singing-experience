// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, type ComputedRef, ref, type Ref } from 'vue'
import type { RecorderStatus } from '@/components/song-analyser/useVoiceRecorder'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'
import VoiceLayersPage from './VoiceLayersPage.vue'

const mocks = vi.hoisted(() => ({
  isPlaybackQuietWhileMicOpen: false,
  isGameActive: null as unknown,
  isPreviewListening: null as unknown,
  status: null as unknown,
  isPlaying: null as unknown,
  start: vi.fn(),
  play: vi.fn(),
}))

vi.mock('@/utils/microphoneStream', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/microphoneStream')>()),
  isPlaybackQuietWhileMicOpen: () => mocks.isPlaybackQuietWhileMicOpen,
}))

vi.mock('@/composables/useIdlePreview', () => ({
  useIdlePreview: (options: { isGameActive: unknown }) => {
    mocks.isGameActive = options.isGameActive

    return {
      previewFrequency: computed(() => 440),
      previewMidi: computed(() => 69),
      isPreviewListening: (mocks.isPreviewListening = ref(true)),
      rawLevel: ref(0.05),
      rawPeakLevel: ref(0.2),
    }
  },
}))

vi.mock('./useLayerRecording', () => ({
  useLayerRecording: () => ({
    status: (mocks.status = ref<RecorderStatus>('idle')),
    start: mocks.start,
  }),
}))

vi.mock('./useLayersPlayer', () => ({
  useLayersPlayer: () => ({
    tracks: ref([]),
    isPlaying: (mocks.isPlaying = ref(false)),
    play: mocks.play,
    pause: () => {},
    seekTo: () => {},
  }),
}))

const isPreviewClosed = () => (mocks.isGameActive as ComputedRef<boolean>).value

function mountDisplay() {
  return mount(VoiceLayersPage, {
    global: { stubs: { VoiceLayersDisplay: true } },
  }).getComponent(VoiceLayersDisplay)
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  mocks.isPlaybackQuietWhileMicOpen = false
  mocks.start.mockReset()
  mocks.play.mockReset()
})

describe('VoiceLayersPage - the preview mic while recording', () => {
  /* Whether the preview was closed as the recorder started, and after */
  async function record({ isListening = true } = {}) {
    let wasClosedAtStart: boolean | null = null
    mocks.start.mockImplementation(async () => {
      wasClosedAtStart = isPreviewClosed()
      ;(mocks.status as Ref<RecorderStatus>).value = 'starting'
    })
    const display = mountDisplay()
    ;(mocks.isPreviewListening as Ref<boolean>).value = isListening
    display.vm.$emit('record', 0)
    await flushPromises()
    /* The permission Record asked for lets the preview listen too */
    ;(mocks.isPreviewListening as Ref<boolean>).value = true

    return { wasClosedAtStart, isClosedDuring: isPreviewClosed() }
  }

  test('should close on iOS before the recorder opens its own', async () => {
    mocks.isPlaybackQuietWhileMicOpen = true

    expect(await record()).toEqual({
      wasClosedAtStart: true,
      isClosedDuring: true,
    })
  })

  test('should stay open elsewhere', async () => {
    expect(await record()).toEqual({
      wasClosedAtStart: false,
      isClosedDuring: false,
    })
  })

  test('should not open mid-take if it was closed', async () => {
    const { isClosedDuring } = await record({ isListening: false })

    expect(isClosedDuring).toBe(true)
  })

  test('should come back for the next track', async () => {
    mocks.isPlaybackQuietWhileMicOpen = true
    await record()
    ;(mocks.status as Ref<RecorderStatus>).value = 'idle'

    expect(isPreviewClosed()).toBe(false)
  })
})

describe('VoiceLayersPage - the preview mic while tracks play', () => {
  test.each([
    { where: 'on iOS', isQuiet: true, isClosed: true },
    { where: 'elsewhere', isQuiet: false, isClosed: false },
  ])('should be closed $where: $isClosed', async ({ isQuiet, isClosed }) => {
    mocks.isPlaybackQuietWhileMicOpen = isQuiet
    let wasClosedAtPlay: boolean | null = null
    mocks.play.mockImplementation(() => {
      wasClosedAtPlay = isPreviewClosed()
      ;(mocks.isPlaying as Ref<boolean>).value = true
    })

    mountDisplay().props('player').play()
    await flushPromises()

    expect(wasClosedAtPlay).toBe(isClosed)
    expect(isPreviewClosed()).toBe(isClosed)
  })
})
