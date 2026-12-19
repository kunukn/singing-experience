// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'
import en from '@/locales/en.json'
import { CLIPPING_LEVEL, type SoundLevel } from './voiceVolume'
import VolumeBar from './VolumeBar.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const copy = en.songAnalyser.volume

async function mountSinging(level: SoundLevel) {
  const wrapper = mount(VolumeBar, {
    props: { level, isSinging: true },
    global: { plugins: [i18n] },
  })
  vi.advanceTimersByTime(1500)
  await nextTick()

  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('VolumeBar', () => {
  test.each([
    { state: 'quiet', level: { rms: 0.003, peak: 0.01 }, hint: copy.tooQuiet },
    { state: 'good', level: { rms: 0.05, peak: 0.2 }, hint: '' },
    {
      state: 'cut off',
      level: { rms: 0.4, peak: CLIPPING_LEVEL },
      hint: copy.tooLoud,
    },
  ])('should give the hint for $state singing', async ({ level, hint }) => {
    const wrapper = await mountSinging(level)
    const meter = wrapper.get('[data-testid="volume-bar-meter"]')

    expect(wrapper.get('[data-testid="volume-bar-hint"]').text()).toBe(hint)
    expect(meter.attributes('aria-valuetext')).toBe(hint || undefined)
  })

  test('should fill further for louder singing', async () => {
    const fillOf = async (rms: number) => {
      const wrapper = await mountSinging({ rms, peak: rms * 3 })

      return Number(
        wrapper
          .get('[data-testid="volume-bar-meter"]')
          .attributes('aria-valuenow'),
      )
    }

    expect(await fillOf(0.1)).toBeGreaterThan(await fillOf(0.02))
  })
})
