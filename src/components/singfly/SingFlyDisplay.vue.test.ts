// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import SingFlyDisplay from './SingFlyDisplay.vue'

vi.mock('@/composables/toneEngine', async () => {
  const { createMockToneEngine } = await import('@/composables/toneEngine.mock')

  return { defaultToneEngine: createMockToneEngine() }
})

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

let unmountGame: (() => void) | null = null

afterEach(() => {
  unmountGame?.()
  unmountGame = null
})

function mountGame() {
  const isListening = ref(false)
  const isMicDenied = ref(false)
  const wrapper = mount(SingFlyDisplay, {
    props: {
      /* Raw, or the reactive props would unwrap the refs in it */
      detection: markRaw({
        frequency: ref(null),
        noteInfo: ref(null),
        clarity: ref(0),
        isListening,
        isClean: ref(false),
        error: ref(null),
        /* A denied mic resolves without listening, like the real one */
        start: async () => {
          isListening.value = !isMicDenied.value

          return isListening.value
        },
        stop: () => {
          isListening.value = false
        },
      }),
      rangeIndex: 0,
      gameDurationSec: 30,
      difficulty: 'easy',
      isPitchSnapEnabled: false,
      simulateIdlePreview: true,
    },
    global: {
      plugins: [i18n, createPinia(), PrimeVue],
      stubs: { SingFlyCanvas: true },
    },
  })
  unmountGame = () => wrapper.unmount()

  async function press(name: string) {
    const button = wrapper
      .findAll('button')
      .find((candidate) => candidate.text() === name)
    if (!button) throw new Error(`No "${name}" button on screen`)

    await button.trigger('click')
    await flushPromises()
  }

  const buttonNames = () =>
    wrapper.findAll('button').map((button) => button.text())

  return { isMicDenied, press, buttonNames }
}

describe('SingFlyDisplay - denied mic', () => {
  test('should stay on the start screen', async () => {
    const { isMicDenied, press, buttonNames } = mountGame()
    isMicDenied.value = true

    await press('Start')

    expect(buttonNames()).toContain('Start')
    expect(buttonNames()).not.toContain('Stop')
  })

  test('should keep the finished round on screen on Play Again', async () => {
    const { isMicDenied, press, buttonNames } = mountGame()
    await press('Start')
    await press('Stop')
    isMicDenied.value = true

    await press('Play Again')

    expect(buttonNames()).toContain('Play Again')
    expect(buttonNames()).not.toContain('Stop')
  })
})
