// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import SteppedSlider from '@/components/generic/SteppedSlider.vue'
import { compressTake } from './compressTake'
import TakePlayer from './TakePlayer.vue'

/* Only the encoder is faked: the size estimate is the real one. */
vi.mock('./compressTake', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./compressTake')>()),
  compressTake: vi.fn(),
}))

const DOWNLOAD_BUTTON = '[data-testid="take-download"]'
const SMALL_BUTTON = '[data-testid="take-download-small"]'
const SMALL_ERROR = '[data-testid="take-download-small-error"]'
const RECORDED_AT = new Date(2026, 10, 5, 21, 30)

const wavTake = () => new Blob(['wav'], { type: 'audio/wav' })

function mountPlayer(blob: Blob = wavTake(), mimeType = 'audio/wav') {
  return mount(TakePlayer, {
    props: { blob, mimeType, recordedAt: RECORDED_AT },
    global: {
      plugins: [
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
        PrimeVue,
      ],
    },
  })
}

let savedFiles: string[] = []

/* happy-dom has no Web Audio: every take reads as three seconds long */
class FakeOfflineAudioContext {
  decodeAudioData = async () => ({ duration: 3 })
}

beforeEach(() => {
  savedFiles = []
  vi.stubGlobal('OfflineAudioContext', FakeOfflineAudioContext)
  vi.mocked(compressTake)
    .mockReset()
    .mockResolvedValue(new Blob(['m4a'], { type: 'audio/mp4' }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    savedFiles.push(this.download)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('TakePlayer - small file', () => {
  test('should save the take as a small .m4a', async () => {
    const take = wavTake()
    const wrapper = mountPlayer(take)

    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()

    expect(compressTake).toHaveBeenCalledWith(take)
    expect(savedFiles).toEqual(['voice-recording-2026-11-05-2130.m4a'])
  })

  test('should reuse the small file on a second tap', async () => {
    const wrapper = mountPlayer()

    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()
    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()

    expect(compressTake).toHaveBeenCalledTimes(1)
    expect(savedFiles).toHaveLength(2)
  })

  test('should make a new small file for a new take', async () => {
    const wrapper = mountPlayer()

    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()
    await wrapper.setProps({ blob: wavTake() })
    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()

    expect(compressTake).toHaveBeenCalledTimes(2)
  })

  test('should explain when the small file fails and save nothing', async () => {
    vi.mocked(compressTake).mockRejectedValue(new Error('no encoder'))
    const wrapper = mountPlayer()

    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()

    expect(wrapper.get(SMALL_ERROR).text()).toBe(
      'Failed to make a small file. You can still download the full one.',
    )
    expect(savedFiles).toEqual([])
  })

  test('should not offer a small file for an older compressed take', () => {
    const wrapper = mountPlayer(
      new Blob(['webm'], { type: 'audio/webm' }),
      'audio/webm',
    )

    expect(wrapper.find(SMALL_BUTTON).exists()).toBe(false)
  })
})

describe('TakePlayer - file sizes', () => {
  const bytes = (count: number, type: string) =>
    new Blob([new Uint8Array(count)], { type })

  test('should show the size of the full download', () => {
    const wrapper = mountPlayer(bytes(576_000, 'audio/wav'))

    expect(wrapper.get(DOWNLOAD_BUTTON).text()).toBe('Download · 576 kB')
  })

  test('should estimate the small file once the length is known', async () => {
    const wrapper = mountPlayer()
    expect(wrapper.get(SMALL_BUTTON).text()).toBe('Small file')

    await flushPromises()

    expect(wrapper.get(SMALL_BUTTON).text()).toBe('Small file · ~48 kB')
  })

  test('should show the real small file size once it is made', async () => {
    vi.mocked(compressTake).mockResolvedValue(bytes(51_000, 'audio/mp4'))
    const wrapper = mountPlayer()

    await wrapper.get(SMALL_BUTTON).trigger('click')
    await flushPromises()

    expect(wrapper.get(SMALL_BUTTON).text()).toBe('Small file · 51 kB')
  })
})

describe('TakePlayer - position', () => {
  const SLIDER = '[data-testid="take-position"]'
  const TIME = '[data-testid="take-time"]'

  async function mountReady() {
    const wrapper = mountPlayer()
    await flushPromises()

    return { wrapper, slider: wrapper.getComponent(SteppedSlider) }
  }

  test('should jump once, on release, when the handle is dragged', async () => {
    const { wrapper, slider } = await mountReady()
    const handle = wrapper.get(`${SLIDER} [role="slider"]`)

    await handle.trigger('pointerdown')
    slider.vm.$emit('update:modelValue', 1)
    slider.vm.$emit('update:modelValue', 2)
    await flushPromises()
    expect(wrapper.get(TIME).text()).toBe('0:02 / 0:03')
    expect(wrapper.emitted('playheadChange')).toBeUndefined()

    await handle.trigger('pointerup')

    expect(wrapper.emitted('playheadChange')).toEqual([[2000]])
  })

  test('should jump at once from the keyboard', async () => {
    const { wrapper, slider } = await mountReady()

    slider.vm.$emit('update:modelValue', 1)
    await flushPromises()

    expect(wrapper.emitted('playheadChange')).toEqual([[1000]])
  })
})

describe('TakePlayer - play from the start', () => {
  const PLAY = '[data-testid="take-play"]'
  const FROM_START = '[data-testid="take-play-from-start"]'
  /* Where each sound started in the take, in seconds */
  let startOffsets: number[] = []

  /* Just enough Web Audio to start a sound; the clock never moves */
  class FakeAudioContext extends EventTarget {
    state = 'running'
    currentTime = 0
    destination = {}
    resume = () => Promise.resolve()
    close = () => Promise.resolve()
    createGain = () => ({
      gain: {
        value: 1,
        cancelScheduledValues: () => {},
        setValueAtTime: () => {},
        linearRampToValueAtTime: () => {},
      },
      connect: (next: unknown) => next,
      disconnect: () => {},
    })
    createBufferSource = () =>
      Object.assign(new EventTarget(), {
        buffer: null,
        connect: (next: unknown) => next,
        start: (_when: number, offset: number) => startOffsets.push(offset),
        stop: () => {},
      })
  }

  beforeEach(() => {
    startOffsets = []
    vi.stubGlobal('AudioContext', FakeAudioContext)
  })

  test('should play a still take that is already at the start', async () => {
    const wrapper = mountPlayer()
    await flushPromises()

    await wrapper.get(FROM_START).trigger('click')
    await flushPromises()

    expect(startOffsets).toEqual([0])
    expect(wrapper.get(PLAY).attributes('data-playing')).toBe('true')
  })

  test('should play from the start after a pause partway', async () => {
    const wrapper = mountPlayer()
    await flushPromises()
    wrapper.getComponent(SteppedSlider).vm.$emit('update:modelValue', 2)
    await flushPromises()

    await wrapper.get(FROM_START).trigger('click')
    await flushPromises()

    expect(startOffsets).toEqual([0])
    expect(wrapper.get(PLAY).attributes('data-playing')).toBe('true')
    expect(wrapper.emitted('playheadChange')?.at(-1)).toEqual([0])
  })
})

describe('TakePlayer - phone download menu', () => {
  const MENU_BUTTON = '[data-testid="take-download-menu-button"]'

  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query.includes('width <'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
  })

  async function openMenu() {
    const wrapper = mount(TakePlayer, {
      props: {
        blob: wavTake(),
        mimeType: 'audio/wav',
        recordedAt: RECORDED_AT,
      },
      attachTo: document.body,
      global: {
        plugins: [
          createI18n({ legacy: false, locale: 'en', messages: { en } }),
          PrimeVue,
        ],
      },
    })
    await flushPromises()
    await wrapper.get(MENU_BUTTON).trigger('click')
    await flushPromises()

    return wrapper
  }

  /* The popup menu is teleported to the body. Its item listens on the
   * content, not the link, whose click the file spy above swallows. */
  function pick(label: string) {
    const item = [
      ...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((menuItem) => menuItem.textContent?.startsWith(label))
    item
      ?.querySelector('[data-pc-section="itemcontent"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }

  afterEach(() => {
    document.body.innerHTML = ''
  })

  test('should show one Download button instead of the two', async () => {
    const wrapper = await openMenu()

    expect(wrapper.get(MENU_BUTTON).text()).toBe('Download')
    expect(wrapper.find(DOWNLOAD_BUTTON).exists()).toBe(false)
    expect(wrapper.find(SMALL_BUTTON).exists()).toBe(false)
    wrapper.unmount()
  })

  test('should save the full take from the menu', async () => {
    const wrapper = await openMenu()

    pick('Download ·')
    await flushPromises()

    expect(savedFiles).toEqual(['voice-recording-2026-11-05-2130.wav'])
    wrapper.unmount()
  })

  test('should save the small file from the menu', async () => {
    const wrapper = await openMenu()

    pick('Small file')
    await flushPromises()

    expect(compressTake).toHaveBeenCalledTimes(1)
    expect(savedFiles).toEqual(['voice-recording-2026-11-05-2130.m4a'])
    wrapper.unmount()
  })
})
