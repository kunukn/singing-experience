// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { NO_BEAT, type TempoOptions } from '@/utils/tempo'
import TempoPicker from './TempoPicker.vue'

enableAutoUnmount(afterEach)

/* The panel opens outside the wrapper, straight in the body */
const button = (testId: string) =>
  document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!

const OPTIONS: TempoOptions = {
  minBpm: 40,
  maxBpm: 200,
  defaultBpm: 100,
  presets: [60, 80, 100, 120],
  beatsPerBar: 4,
  hasNoBeat: true,
}
const LOCKED_HINT = 'Remove your tracks'

async function openPanel({
  bpm = OPTIONS.defaultBpm,
  isLocked = false,
  options = OPTIONS,
}) {
  const wrapper = mount(TempoPicker, {
    props: {
      modelValue: bpm,
      'onUpdate:modelValue': (modelValue: number) =>
        wrapper.setProps({ modelValue }),
      beatPreview: {
        isPlaying: ref(false),
        beat: ref(null),
        start: vi.fn(),
        stop: vi.fn(),
      },
      options,
      isLocked,
      lockedHint: isLocked ? LOCKED_HINT : undefined,
      disabled: false,
    },
    global: {
      plugins: [
        createPinia(),
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
        PrimeVue,
      ],
    },
  })
  await wrapper.get('[data-testid="tempo-picker"]').trigger('click')

  return {
    wrapper,
    bpm: () => wrapper.props('modelValue'),
    async press(testId: string) {
      button(testId).click()
      await nextTick()
    },
  }
}

describe('TempoPicker', () => {
  test('should reach every tempo, one at a time', async () => {
    const { bpm, press } = await openPanel({ bpm: 96 })

    await press('tempo-slower')
    expect(bpm()).toBe(95)
    expect(button('tempo-value').textContent).toContain('95')

    await press('tempo-faster')
    expect(bpm()).toBe(96)
  })

  test.each([
    {
      end: 'slowest',
      bpm: OPTIONS.minBpm,
      stuck: 'tempo-slower',
      free: 'tempo-faster',
    },
    {
      end: 'fastest',
      bpm: OPTIONS.maxBpm,
      stuck: 'tempo-faster',
      free: 'tempo-slower',
    },
  ])('should go no further at the $end', async ({ bpm, stuck, free }) => {
    await openPanel({ bpm })

    expect(button(stuck).disabled).toBe(true)
    expect(button(free).disabled).toBe(false)
  })

  test('should bring the last tempo back after No beat', async () => {
    const { bpm, press } = await openPanel({ bpm: 95 })

    await press('tempo-no-beat')
    expect(bpm()).toBe(NO_BEAT)
    expect(button('tempo-listen').disabled).toBe(true)

    await press('tempo-faster')
    expect(bpm()).toBe(95)
  })

  test('should start at the default when there never was a beat', async () => {
    const { bpm, press } = await openPanel({ bpm: NO_BEAT })

    await press('tempo-slower')

    expect(bpm()).toBe(OPTIONS.defaultBpm)
  })

  test('should not offer No beat where the song needs a tempo', async () => {
    const { bpm, press } = await openPanel({
      bpm: 100,
      options: { ...OPTIONS, hasNoBeat: false },
    })

    await press('tempo-faster')

    expect(bpm()).toBe(101)
    expect(button('tempo-no-beat')).toBeNull()
  })

  test('should still play a locked tempo, and say why it is locked', async () => {
    const { wrapper, press } = await openPanel({ isLocked: true })

    expect(button('tempo-slower').disabled).toBe(true)
    expect(button('tempo-no-beat').disabled).toBe(true)
    expect(button('tempo-panel').textContent).toContain(LOCKED_HINT)

    await press('tempo-listen')
    expect(wrapper.emitted('listen')).toHaveLength(1)
  })
})
