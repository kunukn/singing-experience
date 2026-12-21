// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import en from '@/locales/en.json'
import { DEFAULT_MY_VOICE_RANGE } from '@/utils/normalizeVoiceRange'
import { formatRange } from './voiceRangeNotes'
import {
  RANGE_FINDER_HOLD_MS,
  RECORD_FLASH_MS,
  SAVED_FLASH_MS,
} from './useRangeFinder'
import { useVoiceRangeSlots, type VoiceRangeSlot } from './useVoiceRangeSlots'
import VoiceRangeEndPicker from './VoiceRangeEndPicker.vue'
import VoiceRangeFinderDisplay from './VoiceRangeFinderDisplay.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const G2_HZ = 98

const D3_HZ = 146.83

const A3_HZ = 220

const { isPreviewEnabled } = useSettings()
const { setMyVoiceRange } = useMyVoiceRange()

/* Saved through the slots' own writer, so the stored shape is whatever the
 * app writes today. The scope ends the writer's storage listeners again. */
async function saveSlot(index: number, slot: VoiceRangeSlot) {
  const scope = effectScope()
  scope.run(() =>
    useVoiceRangeSlots('syng.voiceRangeSlots').saveSlot(index, slot),
  )
  await nextTick() // useLocalStorage writes on the next flush
  scope.stop()
}

async function createTestRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  await router.push('/')

  return router
}

/* attachTo: isVisible() only sees a hidden tab panel's display:none on an
 * attached element */
async function mountDisplay(attachTo?: HTMLElement) {
  const router = await createTestRouter()
  const frequency = ref<number | null>(null)
  const isListening = ref(false)
  const detection = {
    frequency,
    isClean: ref(true),
    level: ref(0),
    isListening,
    error: ref<string | null>(null),
    start: vi.fn(() => {
      isListening.value = true

      return true
    }),
    stop: vi.fn(() => {
      isListening.value = false
    }),
  }
  const wrapper = mount(VoiceRangeFinderDisplay, {
    props: { detection, simulateIdlePreview: true },
    attachTo,
    global: { plugins: [i18n, PrimeVue, router] },
  })

  return { wrapper, frequency, detection, router }
}

type DisplayWrapper = Awaited<ReturnType<typeof mountDisplay>>['wrapper']

const liveLinesOf = (wrapper: DisplayWrapper) =>
  wrapper.findAll('[data-testid="voice-type-comparison-live-line"]')

describe('VoiceRangeFinderDisplay', () => {
  /* My range and See my voice are module-level refs, which
   * localStorage.clear() alone doesn't reset */
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    setMyVoiceRange(
      DEFAULT_MY_VOICE_RANGE.midiMin,
      DEFAULT_MY_VOICE_RANGE.midiMax,
    )
    isPreviewEnabled.value = false
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe('See your voice', () => {
    test('should draw the sung note on the chart while idle', async () => {
      isPreviewEnabled.value = true
      const { wrapper, frequency } = await mountDisplay()

      frequency.value = D3_HZ
      await nextTick()

      expect(liveLinesOf(wrapper).length).toBeGreaterThan(0)
    })

    test('should hide the line and stop listening when switched off', async () => {
      isPreviewEnabled.value = true
      const { wrapper, frequency, detection } = await mountDisplay()
      frequency.value = D3_HZ
      await nextTick()

      isPreviewEnabled.value = false
      await nextTick()

      expect(detection.stop).toHaveBeenCalled()
      expect(liveLinesOf(wrapper)).toHaveLength(0)
    })

    test('should keep the detector running when a search starts', async () => {
      isPreviewEnabled.value = true
      const { wrapper, detection } = await mountDisplay()
      await nextTick()

      await wrapper
        .get('[data-testid="voice-range-finder-start"]')
        .trigger('click')
      await nextTick()

      expect(detection.stop).not.toHaveBeenCalled()
      expect(detection.isListening.value).toBe(true)
    })
  })

  test('should flash a ✓ when a hold sets a record, then return to live', async () => {
    const { wrapper, frequency } = await mountDisplay()

    await wrapper
      .get('[data-testid="voice-range-finder-start"]')
      .trigger('click')
    frequency.value = G2_HZ
    vi.advanceTimersByTime(RANGE_FINDER_HOLD_MS + 100)
    await nextTick()

    const stepSection = () =>
      wrapper.get('[data-testid="voice-range-finder-step"]')
    expect(stepSection().attributes('data-record-flash')).toBe('true')
    expect(
      wrapper.find('[data-testid="voice-range-finder-record-tick"]').exists(),
    ).toBe(true)
    expect(
      wrapper.get('[data-testid="voice-range-finder-record"]').text(),
    ).toBe('Lowest so far: G2')

    /* Scoped to the step: the hidden Explore panel has its own meter */
    const centsMeter = () => stepSection().get('[data-testid="cents-meter"]')
    expect(centsMeter().attributes('data-visible')).toBe('false')

    vi.advanceTimersByTime(RECORD_FLASH_MS)
    await nextTick()

    expect(centsMeter().attributes('data-visible')).toBe('true')
    expect(stepSection().attributes('data-record-flash')).toBe('false')
    expect(
      wrapper.find('[data-testid="voice-range-finder-record-tick"]').exists(),
    ).toBe(false)
  })

  /* G2–A3 is wider than an octave, so it is saved as sung */
  describe('Pending result preview', () => {
    const DEFAULT_RANGE = formatRange(
      DEFAULT_MY_VOICE_RANGE.midiMin,
      DEFAULT_MY_VOICE_RANGE.midiMax,
    )

    async function singG2ToA3() {
      const mounted = await mountDisplay()
      const { wrapper, frequency } = mounted
      const done = () => wrapper.get('[data-testid="voice-range-finder-done"]')

      await wrapper
        .get('[data-testid="voice-range-finder-start"]')
        .trigger('click')
      for (const hz of [G2_HZ, A3_HZ]) {
        frequency.value = hz
        vi.advanceTimersByTime(RANGE_FINDER_HOLD_MS + 100)
        await nextTick()
        await done().trigger('click')
      }

      return mounted
    }

    const notes = (wrapper: DisplayWrapper) =>
      wrapper.get('[data-testid="my-range-notes"]')
    const previous = (wrapper: DisplayWrapper) =>
      wrapper.find('[data-testid="my-range-previous"]')

    test('should preview the sung range in the card, marked unsaved', async () => {
      const { wrapper } = await singG2ToA3()

      expect(notes(wrapper).text()).toContain('G2–A3')
      expect(notes(wrapper).attributes('data-pending')).toBe('true')
      expect(previous(wrapper).text()).toBe(`Saved: ${DEFAULT_RANGE}`)
      expect(
        wrapper
          .get('[data-testid="my-range-card"]')
          .get('[data-testid="voice-range-width"]')
          .text(),
      ).toBe('14 semitones · 1.2 octaves')
    })

    test('should drop the preview on Try again', async () => {
      const { wrapper } = await singG2ToA3()

      await wrapper
        .get('[data-testid="voice-range-finder-try-again"]')
        .trigger('click')

      expect(notes(wrapper).text()).toContain(DEFAULT_RANGE)
      expect(notes(wrapper).attributes('data-pending')).toBe('false')
      expect(previous(wrapper).exists()).toBe(false)
    })

    test('should keep the range on Use this', async () => {
      const { wrapper } = await singG2ToA3()

      await wrapper
        .get('[data-testid="voice-range-finder-use"]')
        .trigger('click')

      expect(notes(wrapper).text()).toContain('G2–A3')
      expect(notes(wrapper).attributes('data-pending')).toBe('false')
      expect(previous(wrapper).exists()).toBe(false)
      expect(wrapper.find('[data-testid="my-range-saved"]').exists()).toBe(true)
    })

    /* The pickers show the preview, so a pick tweaks the sung range rather
     * than the saved one it would replace */
    test('should save a hand pick on top of the pending range', async () => {
      const B3 = 59
      const { wrapper } = await singG2ToA3()
      const highest = wrapper
        .findAllComponents(VoiceRangeEndPicker)
        .find((picker) => picker.props('end') === 'high')

      expect(highest?.props('modelValue')).toBe(57) // A3
      highest?.vm.$emit('update:modelValue', B3)
      await nextTick()

      expect(notes(wrapper).text()).toContain('G2–B3')
      expect(notes(wrapper).attributes('data-pending')).toBe('false')
      expect(
        wrapper.find('[data-testid="voice-range-finder-result"]').exists(),
      ).toBe(false)
    })

    test('should drop the pending result when a slot is picked', async () => {
      const A2 = 45
      const E4 = 64
      await saveSlot(0, { midiMin: A2, midiMax: E4, name: 'Choir' })
      const { wrapper } = await singG2ToA3()

      await wrapper.get('[data-testid="range-slot-1"]').trigger('click')

      expect(notes(wrapper).text()).toContain('A2–E4')
      expect(notes(wrapper).attributes('data-pending')).toBe('false')
      expect(
        wrapper.find('[data-testid="voice-range-finder-result"]').exists(),
      ).toBe(false)
    })
  })

  test('should save the low end when the high step is skipped', async () => {
    const { wrapper, frequency } = await mountDisplay()
    const done = () => wrapper.get('[data-testid="voice-range-finder-done"]')

    await wrapper
      .get('[data-testid="voice-range-finder-start"]')
      .trigger('click')
    frequency.value = G2_HZ
    vi.advanceTimersByTime(RANGE_FINDER_HOLD_MS + 100)
    await nextTick()
    await done().trigger('click')
    frequency.value = null
    await nextTick()

    expect(
      wrapper
        .get('[data-testid="voice-range-finder-step"]')
        .attributes('data-step'),
    ).toBe('high')
    expect(done().attributes('disabled')).toBeUndefined()

    await done().trigger('click')

    expect(
      wrapper.find('[data-testid="voice-range-finder-step"]').exists(),
    ).toBe(false)
    expect(
      wrapper.get('[data-testid="my-range-notes"]').text().startsWith('G2'),
    ).toBe(true)
    expect(wrapper.find('[data-testid="my-range-saved"]').exists()).toBe(true)
  })

  test('should skip the low step but not save from nothing', async () => {
    const { wrapper } = await mountDisplay()
    const done = () => wrapper.get('[data-testid="voice-range-finder-done"]')

    await wrapper
      .get('[data-testid="voice-range-finder-start"]')
      .trigger('click')
    await done().trigger('click')

    expect(
      wrapper
        .get('[data-testid="voice-range-finder-step"]')
        .attributes('data-step'),
    ).toBe('high')
    expect(done().attributes('disabled')).toBeDefined()
  })

  test('should show a ✓ beside the range after a sung save, then hide it', async () => {
    const { wrapper, frequency } = await mountDisplay()
    const savedTick = () => wrapper.find('[data-testid="my-range-saved"]')

    await wrapper.get('[data-testid="my-range-sing-lowest"]').trigger('click')
    frequency.value = G2_HZ
    vi.advanceTimersByTime(RANGE_FINDER_HOLD_MS + 100)
    await nextTick()
    await wrapper
      .get('[data-testid="voice-range-finder-done"]')
      .trigger('click')

    /* The new singer's G3–G4 with its low end moved down to the sung G2 */
    expect(wrapper.get('[data-testid="my-range-notes"]').text()).toContain(
      'G2–G4',
    )
    expect(savedTick().exists()).toBe(true)

    vi.advanceTimersByTime(SAVED_FLASH_MS)
    await nextTick()

    expect(savedTick().exists()).toBe(false)
  })

  test('should set My range from a saved slot and mark it', async () => {
    const A2 = 45
    const E4 = 64
    await saveSlot(0, { midiMin: A2, midiMax: E4, name: 'Choir' })
    const { wrapper } = await mountDisplay()
    const slot = () => wrapper.get('[data-testid="range-slot-1"]')

    await slot().trigger('click')

    expect(wrapper.get('[data-testid="my-range-notes"]').text()).toContain(
      'A2–E4',
    )
    expect(
      wrapper
        .get('[data-testid="my-range-card"]')
        .get('[data-testid="voice-range-width"]')
        .text(),
    ).toBe('19 semitones · 1.6 octaves')
    expect(wrapper.find('[data-testid="my-range-saved"]').exists()).toBe(true)
    expect(slot().attributes('data-active')).toBe('true')
  })

  describe('Explore tab', () => {
    const openExplore = (wrapper: DisplayWrapper) =>
      wrapper
        .get('[data-testid="voice-range-finder-tab-explore"]')
        .trigger('click')

    /* Both panels stay mounted, so "shown" has to be read from visibility
     * and the URL, not from what is in the DOM */
    test('should open from its tab, keep the tab in the URL, and show the live note in place of the My range card', async () => {
      isPreviewEnabled.value = true
      const { wrapper, frequency, router } = await mountDisplay(document.body)
      const explore = wrapper.get('[data-testid="voice-range-explore"]')
      const myRangeCard = wrapper.get('[data-testid="my-range-card"]')
      expect(explore.isVisible()).toBe(false)

      await openExplore(wrapper)
      await flushPromises()
      frequency.value = D3_HZ
      await nextTick()

      expect(router.currentRoute.value.query.tab).toBe('explore')
      expect(explore.isVisible()).toBe(true)
      expect(myRangeCard.isVisible()).toBe(false)
      expect(
        explore.get('[data-testid="voice-range-explore-note"]').text(),
      ).toBe('D3')
      expect(
        explore
          .findAll('[data-testid="voice-type-comparison-row"]')
          .some((row) => row.attributes('data-sounding') === 'true'),
      ).toBe(true)
      wrapper.unmount()
    })

    test('should cancel a running search when switching tabs', async () => {
      const { wrapper, detection } = await mountDisplay()

      await wrapper
        .get('[data-testid="voice-range-finder-start"]')
        .trigger('click')
      expect(detection.isListening.value).toBe(true)

      await openExplore(wrapper)
      await flushPromises()

      expect(detection.stop).toHaveBeenCalled()
      expect(
        wrapper.find('[data-testid="voice-range-finder-step"]').exists(),
      ).toBe(false)
    })
  })
})
