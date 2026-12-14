import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'

import type { RecorderStatus } from '@/components/song-analyser/useVoiceRecorder'
import en from '@/locales/en.json'

import { DEFAULT_AMOUNT } from './voiceEffects'
import VoiceEffectsDisplay from './VoiceEffectsDisplay.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const RECORD = '[data-testid="effects-record"]'
const STOP = '[data-testid="effects-stop"]'

let wrapper: VueWrapper

function mountDisplay() {
  wrapper = mount(VoiceEffectsDisplay, {
    props: {
      status: 'idle' as RecorderStatus,
      elapsedMs: 0,
      take: null,
      errorKey: null,
      rendered: null,
      isRendering: false,
      hasRenderFailed: false,
      effect: 'echo',
      amount: DEFAULT_AMOUNT,
      isAutotuneOn: false,
    },
    /* Attached, so focus is real */
    attachTo: document.body,
    global: { plugins: [i18n] },
  })

  return wrapper
}

/* What the page does once the singer presses Record: starting, then recording */
async function startRecording() {
  await wrapper.setProps({ status: 'starting' })
  await wrapper.setProps({ status: 'recording' })
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  wrapper?.unmount()
})

describe('VoiceEffectsDisplay - keyboard', () => {
  test('should move focus to Stop when Record was pressed from the keyboard', async () => {
    mountDisplay()
    const record = wrapper.get<HTMLButtonElement>(RECORD)

    record.element.focus()
    await record.trigger('click')
    await startRecording()

    expect(document.activeElement).toBe(wrapper.get(STOP).element)
  })

  test('should leave focus alone when Record had no focus', async () => {
    mountDisplay()

    await wrapper.get(RECORD).trigger('click')
    await startRecording()

    expect(document.activeElement).not.toBe(wrapper.get(STOP).element)
  })

  test('should forget the request when recording never started', async () => {
    mountDisplay()
    const record = wrapper.get<HTMLButtonElement>(RECORD)

    record.element.focus()
    await record.trigger('click')
    await wrapper.setProps({ status: 'starting' })
    await wrapper.setProps({ status: 'idle' })
    await startRecording()

    expect(document.activeElement).not.toBe(wrapper.get(STOP).element)
  })

  test('should move focus back to Record when recording ends with Stop focused', async () => {
    mountDisplay()
    await wrapper.setProps({ status: 'recording' })
    wrapper.get<HTMLButtonElement>(STOP).element.focus()

    /* Pressed, or the time limit: either way the status goes back to idle */
    await wrapper.setProps({ status: 'idle' })

    expect(document.activeElement).toBe(wrapper.get(RECORD).element)
  })

  test('should leave focus alone when recording ends without Stop focused', async () => {
    mountDisplay()
    await wrapper.setProps({ status: 'recording' })

    await wrapper.setProps({ status: 'idle' })

    expect(document.activeElement).not.toBe(wrapper.get(RECORD).element)
  })
})
