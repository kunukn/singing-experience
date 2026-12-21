// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { midiToFrequency } from '@/utils/noteUtils'
import SingToneChart from './SingToneChart.vue'
import SingToneDisplay from './SingToneDisplay.vue'
import { useSingTone } from './useSingTone'

vi.mock('@/composables/toneEngine', async () => {
  const { createMockToneEngine } = await import('@/composables/toneEngine.mock')

  return { defaultToneEngine: createMockToneEngine() }
})

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const G3_MIDI = 55

let unmountGame: (() => void) | null = null

afterEach(() => {
  unmountGame?.()
  unmountGame = null
  useSettings().isGameCentsEnabled.value = false
  usePitchSnap().isPitchSnapEnabled.value = false
})

/* The start screen with "See my voice" hearing a G3 that is 39 cents sharp */
function mountIdlePreview() {
  const Host = defineComponent({
    setup() {
      const isListening = ref(false)
      const game = useSingTone({
        pitchDetection: {
          frequency: ref(null),
          noteInfo: ref(null),
          clarity: ref(0),
          isListening,
          isClean: ref(false),
          error: ref(null),
          start: async () => (isListening.value = true),
          stop: () => {
            isListening.value = false
          },
        },
      })

      return () =>
        h(SingToneDisplay, {
          game,
          durationSec: 1,
          rangeIndex: 0,
          totalRounds: 5,
          disableIdlePreview: true,
          overridePreviewMidi: G3_MIDI,
          overridePreviewFrequency: midiToFrequency(G3_MIDI + 0.39),
        })
    },
  })
  const wrapper = mount(Host, {
    global: {
      plugins: [i18n, createPinia(), PrimeVue],
      stubs: { SingToneChart: true },
    },
  })
  unmountGame = () => wrapper.unmount()

  return wrapper.findComponent(SingToneChart)
}

describe('SingToneDisplay - cents on the idle preview', () => {
  test('should show the note name alone by default', () => {
    const chart = mountIdlePreview()

    expect(chart.props('shouldShowCents')).toBe(false)
  })

  test('should show cents when the singer turned them on', () => {
    useSettings().isGameCentsEnabled.value = true
    const chart = mountIdlePreview()

    expect(chart.props('shouldShowCents')).toBe(true)
  })

  test('should show the note name alone with Snap on', () => {
    useSettings().isGameCentsEnabled.value = true
    usePitchSnap().isPitchSnapEnabled.value = true
    const chart = mountIdlePreview()

    expect(chart.props('shouldShowCents')).toBe(false)
  })
})
