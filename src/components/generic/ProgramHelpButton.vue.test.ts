// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import ProgramHelpButton from './ProgramHelpButton.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

/* The popover renders into document.body, outside the wrapper */
async function openHelp(programKey: string) {
  const wrapper = mount(ProgramHelpButton, {
    props: { programKey },
    global: { plugins: [i18n, PrimeVue] },
    attachTo: document.body,
  })
  await wrapper.get('[data-testid="program-help"]').trigger('click')

  return wrapper
}

describe('ProgramHelpButton', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  test('should explain a toggle in the program’s own words when it has them', async () => {
    await openHelp('singFly')

    expect(document.body.textContent).toContain(
      en.programHelp.singFly.controls.snap,
    )
    expect(document.body.textContent).not.toContain(
      en.controls.snap.description,
    )
  })

  test('should explain a toggle with the shared words otherwise', async () => {
    await openHelp('singTone')

    expect(document.body.textContent).toContain(en.controls.snap.description)
  })
})
