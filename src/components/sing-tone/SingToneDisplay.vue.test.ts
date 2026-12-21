// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import {
  frequencyToNote,
  midiToFrequency,
  type NoteInfo,
} from '@/utils/noteUtils'
import SingToneChart from './SingToneChart.vue'
import SingToneDisplay from './SingToneDisplay.vue'
import { DEAF_PERIOD_MS, SKIP_UNLOCK_MS, useSingTone } from './useSingTone'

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

/* A game in progress, sung to through a simulated mic */
async function mountPlayingGame() {
  const frequency = ref<number | null>(null)
  const noteInfo = ref<NoteInfo | null>(null)
  const isListening = ref(false)
  let game!: ReturnType<typeof useSingTone>
  const Host = defineComponent({
    setup() {
      game = useSingTone({
        firstTargetMidi: G3_MIDI,
        pitchDetection: {
          frequency,
          noteInfo,
          clarity: ref(1),
          isListening,
          isClean: ref(true),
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
          durationSec: 0.5,
          rangeIndex: 0,
          totalRounds: 5,
          disableIdlePreview: true,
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
  await game.start()

  return {
    chart: wrapper.findComponent(SingToneChart),
    game,
    sing: (midi: number) => {
      frequency.value = midiToFrequency(midi)
      noteInfo.value = frequencyToNote(frequency.value)
    },
  }
}

describe('SingToneDisplay - matched tones on the chart', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should count a tone the singer held', async () => {
    const { chart, game, sing } = await mountPlayingGame()
    sing(G3_MIDI)
    /* The deaf window, then the half-second hold */
    await vi.advanceTimersByTimeAsync(DEAF_PERIOD_MS + 700)

    expect(game.completedCount.value).toBe(1)
    expect(chart.props('matchedCount')).toBe(1)
  })

  test('should not count a skipped tone', async () => {
    const { chart, game } = await mountPlayingGame()
    await vi.advanceTimersByTimeAsync(SKIP_UNLOCK_MS + 100)
    game.skip()
    await nextTick()

    expect(game.completedCount.value).toBe(1)
    expect(chart.props('matchedCount')).toBe(0)
  })
})
