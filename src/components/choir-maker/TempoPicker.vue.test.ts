// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { DEFAULT_BPM, MAX_BPM, MIN_BPM, NO_BEAT } from './beat'
import TempoPicker from './TempoPicker.vue'

enableAutoUnmount(afterEach)

/* The panel opens outside the wrapper, straight in the body */
const button = (testId: string) =>
  document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!

async function openPanel({ bpm = DEFAULT_BPM as number, isLocked = false }) {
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
      isLocked,
      hasTracks: isLocked,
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
  await wrapper.get('[data-testid="choir-maker-tempo"]').trigger('click')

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
      bpm: MIN_BPM,
      stuck: 'tempo-slower',
      free: 'tempo-faster',
    },
    {
      end: 'fastest',
      bpm: MAX_BPM,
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

    expect(bpm()).toBe(DEFAULT_BPM)
  })

  test('should still play a locked tempo, and say why it is locked', async () => {
    const { wrapper, press } = await openPanel({ isLocked: true })

    expect(button('tempo-slower').disabled).toBe(true)
    expect(button('tempo-no-beat').disabled).toBe(true)
    expect(button('tempo-panel').textContent).toContain(en.choirMaker.tempoHint)

    await press('tempo-listen')
    expect(wrapper.emitted('listen')).toHaveLength(1)
  })
})
