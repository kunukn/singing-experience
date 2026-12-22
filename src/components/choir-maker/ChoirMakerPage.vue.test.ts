// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { computed, type ComputedRef, ref, type Ref } from 'vue'
import type { RecorderStatus } from '@/components/song-analyser/useVoiceRecorder'
import ChoirMakerDisplay from './ChoirMakerDisplay.vue'
import ChoirMakerPage from './ChoirMakerPage.vue'

const mocks = vi.hoisted(() => ({
  isPlaybackQuietWhileMicOpen: false,
  isGameActive: null as unknown,
  isPreviewListening: null as unknown,
  status: null as unknown,
  isPlaying: null as unknown,
  start: vi.fn(),
  play: vi.fn(),
  isBeatPlaying: null as unknown,
  startBeat: vi.fn(),
  stopBeat: vi.fn(),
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

vi.mock('./useTrackRecording', () => ({
  useTrackRecording: () => ({
    status: (mocks.status = ref<RecorderStatus>('idle')),
    start: mocks.start,
  }),
}))

vi.mock('./useTracksPlayer', () => ({
  useTracksPlayer: () => ({
    mixTracks: ref([]),
    isPlaying: (mocks.isPlaying = ref(false)),
    play: mocks.play,
    pause: () => {},
    seekTo: () => {},
  }),
}))

vi.mock('@/composables/useBeatPreview', () => ({
  useBeatPreview: () => ({
    isPlaying: (mocks.isBeatPlaying = ref(false)),
    beat: ref(null),
    start: mocks.startBeat,
    stop: mocks.stopBeat,
  }),
}))

const isPreviewClosed = () => (mocks.isGameActive as ComputedRef<boolean>).value

function mountDisplay() {
  return mount(ChoirMakerPage, {
    global: { stubs: { ChoirMakerDisplay: true } },
  }).getComponent(ChoirMakerDisplay)
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  mocks.isPlaybackQuietWhileMicOpen = false
  mocks.start.mockReset()
  mocks.play.mockReset()
  mocks.startBeat.mockReset()
  mocks.stopBeat.mockReset()
})

describe('ChoirMakerPage - the preview mic while recording', () => {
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

describe('ChoirMakerPage - the preview mic while tracks play', () => {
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

describe('ChoirMakerPage - the beat before recording', () => {
  test.each([
    { where: 'on iOS', isQuiet: true, isClosed: true },
    { where: 'elsewhere', isQuiet: false, isClosed: false },
  ])(
    'should close the preview mic $where: $isClosed',
    async ({ isQuiet, isClosed }) => {
      mocks.isPlaybackQuietWhileMicOpen = isQuiet
      let wasClosedAtStart: boolean | null = null
      mocks.startBeat.mockImplementation(() => {
        wasClosedAtStart = isPreviewClosed()
        ;(mocks.isBeatPlaying as Ref<boolean>).value = true
      })

      mountDisplay().props('beatPreview').start()
      await flushPromises()

      expect(wasClosedAtStart).toBe(isClosed)
      expect(isPreviewClosed()).toBe(isClosed)
    },
  )

  test('should stop before a take starts', async () => {
    mountDisplay().vm.$emit('record', 0)
    await flushPromises()

    expect(mocks.stopBeat.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.start.mock.invocationCallOrder[0],
    )
  })
})
