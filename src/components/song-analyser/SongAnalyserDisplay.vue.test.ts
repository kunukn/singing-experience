// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import {
  DEFAULT_PREVIEW_ENABLED,
  DEFAULT_SAVE_RECORDINGS,
  useSettings,
} from '@/composables/useSettings'
import en from '@/locales/en.json'
import { frequencyToNote } from '@/utils/noteUtils'
import {
  DEFAULT_RECORDING_BIT_DEPTH,
  useRecordingBitDepth,
} from './recordingQuality'
import { MIN_RATED_VOICED_MS } from './takeRating'
import { MAX_UPLOAD_MS } from './uploadedTake'
import {
  MAX_RECORDING_MS,
  type RecorderStatus,
  type Take,
} from './useVoiceRecorder'
import SongAnalyserDisplay from './SongAnalyserDisplay.vue'

const fileDialog = vi.hoisted(() => ({
  open: vi.fn(),
  onChange: null as ((files: FileList | null) => void) | null,
}))

vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useFileDialog: () => ({
    open: fileDialog.open,
    onChange: (handler: (files: FileList | null) => void) => {
      fileDialog.onChange = handler
    },
  }),
}))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const TAKE: Take = {
  blob: new Blob(['take'], { type: 'audio/webm' }),
  mimeType: 'audio/webm',
  recordedAt: new Date(0),
  stopReason: 'user',
  hasAutoGain: false,
  source: 'recorded',
}

const PREVIEW_TOGGLE = '[data-testid="recorder-preview"]'
const NOTES_TOGGLE = '[data-testid="recorder-live-notes"]'
const READOUT = '[data-testid="live-note"]'
const VOLUME_BAR = '[data-testid="volume-bar"]'
const QUALITY_TOGGLE = '[data-testid="recorder-quality"]'
const UPLOAD_BUTTON = '[data-testid="recorder-upload"]'

function mountDisplay({
  status = 'idle',
  take = null,
  isSimulated = false,
  isPreviewOn = true,
  isOpeningFile = false,
}: {
  status?: RecorderStatus
  take?: Take | null
  isSimulated?: boolean
  isPreviewOn?: boolean
  isOpeningFile?: boolean
} = {}) {
  useSettings().isPreviewEnabled.value = isPreviewOn

  return mount(SongAnalyserDisplay, {
    props: {
      status,
      take,
      isSimulated,
      isOpeningFile,
      elapsedMs: 0,
      errorKey: null,
      previewNote: frequencyToNote(155.56),
      previewLevel: { rms: 0.05, peak: 0.2 },
    },
    global: {
      plugins: [i18n],
      stubs: { TakePlayer: true, TakeAnalysisPanel: true },
    },
  })
}

/* Each test starts as a new singer. The preview and quality settings live in
 * module-level refs, which clearing localStorage alone does not reset. */
beforeEach(() => {
  localStorage.clear()
  useSettings().isPreviewEnabled.value = DEFAULT_PREVIEW_ENABLED
  useSettings().isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  useRecordingBitDepth().value = DEFAULT_RECORDING_BIT_DEPTH
})

describe('SongAnalyserDisplay - hint', () => {
  /* Sets expectations before recording: shorter takes get notes but no rating */
  test('should give the singing time a rating needs and the recording and file limits', () => {
    const wrapper = mountDisplay()

    expect(wrapper.text()).toContain(
      `for ${MIN_RATED_VOICED_MS / 1000} to ${MAX_RECORDING_MS / 1000} seconds`,
    )

    /* 60 000 ms per minute */
    const maxMinutes = MAX_UPLOAD_MS / 60_000

    expect(wrapper.text()).toContain(
      `Or open a recording of your singing, up to ${maxMinutes} minutes.`,
    )
  })

  test.each([
    { isSaving: true, shown: en.songAnalyser.storage.saved },
    { isSaving: false, shown: en.songAnalyser.storage.memoryOnly },
  ])(
    'should say how long the recording is kept when saving is $isSaving',
    ({ isSaving, shown }) => {
      useSettings().isSaveRecordingsEnabled.value = isSaving
      const wrapper = mountDisplay()

      expect(wrapper.text()).toContain(shown)
    },
  )
})

describe('SongAnalyserDisplay toggles', () => {
  test.each<{
    state: string
    status: RecorderStatus
    take: Take | null
    hasPreview: boolean
    hasNotes: boolean
    hasQuality: boolean
  }>([
    {
      state: 'idle with no take',
      status: 'idle',
      take: null,
      hasPreview: true,
      hasNotes: false,
      hasQuality: true,
    },
    {
      state: 'starting',
      status: 'starting',
      take: null,
      hasPreview: false,
      hasNotes: false,
      hasQuality: false,
    },
    {
      state: 'recording',
      status: 'recording',
      take: null,
      hasPreview: false,
      hasNotes: true,
      hasQuality: false,
    },
    {
      state: 'showing a take',
      status: 'idle',
      take: TAKE,
      hasPreview: false,
      hasNotes: false,
      hasQuality: true,
    },
  ])(
    'should offer the toggle that has an effect when $state',
    ({ status, take, hasPreview, hasNotes, hasQuality }) => {
      const wrapper = mountDisplay({ status, take })

      expect(wrapper.find(PREVIEW_TOGGLE).exists()).toBe(hasPreview)
      expect(wrapper.find(NOTES_TOGGLE).exists()).toBe(hasNotes)
      expect(wrapper.find(QUALITY_TOGGLE).exists()).toBe(hasQuality)
    },
  )

  test('should show the previewed note and its volume when See my voice is on', () => {
    const wrapper = mountDisplay()

    expect(wrapper.get('[data-testid="live-note-label"]').text()).toBe('D♯3')
    expect(wrapper.find(VOLUME_BAR).exists()).toBe(true)
  })

  test.each([
    { state: 'See my voice is off', options: { isPreviewOn: false } },
    { state: 'a take is shown', options: { take: TAKE } },
    { state: 'on the test page', options: { isSimulated: true } },
  ])('should hide the note and the volume when $state', ({ options }) => {
    const wrapper = mountDisplay(options)

    expect(wrapper.find(READOUT).exists()).toBe(false)
    expect(wrapper.find(VOLUME_BAR).exists()).toBe(false)
  })

  test('should offer no preview, quality choice or file opening on the test page', () => {
    const wrapper = mountDisplay({ isSimulated: true })

    expect(wrapper.find(PREVIEW_TOGGLE).exists()).toBe(false)
    expect(wrapper.find(READOUT).exists()).toBe(false)
    expect(wrapper.find(QUALITY_TOGGLE).exists()).toBe(false)
    expect(wrapper.find(UPLOAD_BUTTON).exists()).toBe(false)
  })
})

describe('SongAnalyserDisplay - recording quality', () => {
  test('should start on Standard and switch to Studio when picked', async () => {
    const wrapper = mountDisplay()
    const toggle = wrapper.get(QUALITY_TOGGLE)

    expect(toggle.attributes('data-bit-depth')).toBe('16')

    const studio = toggle
      .findAll('button')
      .find((button) => button.text().startsWith('Studio'))
    await studio!.trigger('click')

    expect(useRecordingBitDepth().value).toBe(24)
    expect(toggle.attributes('data-bit-depth')).toBe('24')
  })
})

describe('SongAnalyserDisplay - opening a file', () => {
  const RECORD_BUTTON = '[data-testid="recorder-record"]'

  beforeEach(() => {
    fileDialog.open.mockReset()
    fileDialog.onChange = null
  })

  test.each<{
    state: string
    status: RecorderStatus
    take: Take | null
    isOffered: boolean
  }>([
    { state: 'idle with no take', status: 'idle', take: null, isOffered: true },
    { state: 'showing a take', status: 'idle', take: TAKE, isOffered: true },
    { state: 'recording', status: 'recording', take: null, isOffered: false },
  ])(
    'should offer to open a file when $state: $isOffered',
    ({ status, take, isOffered }) => {
      const wrapper = mountDisplay({ status, take })

      expect(wrapper.find(UPLOAD_BUTTON).exists()).toBe(isOffered)
    },
  )

  test('should open the file picker and pass on the picked file', async () => {
    const wrapper = mountDisplay()
    const file = new File(['song'], 'song.mp3', { type: 'audio/mpeg' })

    await wrapper.get(UPLOAD_BUTTON).trigger('click')
    fileDialog.onChange?.([file] as unknown as FileList)

    expect(fileDialog.open).toHaveBeenCalledOnce()
    expect(wrapper.emitted('upload')).toEqual([[file]])
  })

  test('should not record while a picked file is being checked', () => {
    const wrapper = mountDisplay({ isOpeningFile: true })

    expect(wrapper.get(RECORD_BUTTON).attributes('disabled')).toBeDefined()
    expect(wrapper.get(UPLOAD_BUTTON).attributes('disabled')).toBeDefined()
  })
})

describe('SongAnalyserDisplay - keyboard', () => {
  test('should move focus from Record to Stop and back from the keyboard', async () => {
    /* Attached, so focus is real */
    const wrapper = mount(SongAnalyserDisplay, {
      props: { status: 'idle', take: null, elapsedMs: 0, errorKey: null },
      attachTo: document.body,
      global: { plugins: [i18n], stubs: { TakePlayer: true } },
    })
    const record = wrapper.get<HTMLButtonElement>(
      '[data-testid="recorder-record"]',
    )

    record.element.focus()
    await record.trigger('click')
    await wrapper.setProps({ status: 'starting' })
    await wrapper.setProps({ status: 'recording' })

    expect(document.activeElement).toBe(
      wrapper.get('[data-testid="recorder-stop"]').element,
    )

    await wrapper.setProps({ status: 'idle' })

    expect(document.activeElement).toBe(
      wrapper.get('[data-testid="recorder-record"]').element,
    )
    wrapper.unmount()
  })
})

describe('SongAnalyserDisplay - spots', () => {
  const spotButtons = (wrapper: ReturnType<typeof mountDisplay>) =>
    wrapper.get('[data-testid="take-spots"]').findAll('button')

  test('should show how each analysed take did', async () => {
    const wrapper = mountDisplay({ take: TAKE })
    await wrapper.setProps({
      filledSpots: [true, true, false],
      spotLevels: ['leadSinger', null, null],
    })

    const [first, second, third] = spotButtons(wrapper)
    expect(first.text()).toContain(
      `Recording 1, ${en.pitchDetector.focus.levels.leadSinger}`,
    )
    expect(first.find('[data-icon="leadSinger"]').exists()).toBe(true)
    expect(second.find('[data-icon]').exists()).toBe(false)
    expect(third.text()).toContain('Empty spot 3')
  })

  test('should lock the pick while a take is on its way', async () => {
    const wrapper = mountDisplay({ take: TAKE, status: 'recording' })
    await wrapper.setProps({ filledSpots: [true, false, false] })
    expect(spotButtons(wrapper)[1].attributes('disabled')).toBeDefined()

    await wrapper.setProps({ status: 'idle' })
    expect(spotButtons(wrapper)[1].attributes('disabled')).toBeUndefined()

    await wrapper.setProps({ isOpeningFile: true })
    expect(spotButtons(wrapper)[1].attributes('disabled')).toBeDefined()
  })
})
