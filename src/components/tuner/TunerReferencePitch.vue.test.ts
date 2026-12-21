// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, test } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import TunerReferencePitch from './TunerReferencePitch.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

let unmountTuner: (() => void) | null = null

afterEach(() => {
  unmountTuner?.()
  unmountTuner = null
})

/* The popover renders in the body, outside the wrapper */
const panelText = () =>
  document.querySelector('[data-testid="reference-pitch-panel"]')?.textContent

async function openMatch(isMicAllowed: boolean) {
  const wrapper = mount(TunerReferencePitch, {
    props: {
      modelValue: 440,
      noteInfo: null,
      isClean: false,
      isListening: false,
      start: async () => isMicAllowed,
    },
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue] },
  })
  unmountTuner = () => wrapper.unmount()

  await wrapper.get('[data-testid="reference-pitch-chip"]').trigger('click')
  await flushPromises()
  document
    .querySelector<HTMLElement>('[data-testid="reference-pitch-match"]')
    ?.click()
  await flushPromises()
}

describe('TunerReferencePitch - match a song', () => {
  test('should listen for a note once the mic is open', async () => {
    await openMatch(true)

    expect(panelText()).toContain(en.tuner.referencePitch.holdSteady)
  })

  test('should go back to the slider when the mic is refused', async () => {
    await openMatch(false)

    expect(panelText()).toContain(en.tuner.referencePitch.match)
    expect(panelText()).not.toContain(en.tuner.referencePitch.holdSteady)
  })
})
