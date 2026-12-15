import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import RecordingClock from './RecordingClock.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

function mountClock(elapsedMs: number) {
  return mount(RecordingClock, {
    props: { elapsedMs },
    global: { plugins: [i18n] },
  })
}

describe('RecordingClock', () => {
  test.each([
    [0, '0:00 / 1:00'],
    [999, '0:00 / 1:00'],
    [12_400, '0:12 / 1:00'],
    [59_999, '0:59 / 1:00'],
    [60_000, '1:00 / 1:00'],
    [61_500, '1:00 / 1:00'],
  ])('should show %i ms as %s', (elapsedMs, text) => {
    expect(mountClock(elapsedMs).text()).toBe(text)
  })

  test('should warn only in the last 10 seconds', () => {
    expect(mountClock(49_999).attributes('data-near-limit')).toBe('false')
    expect(mountClock(50_000).attributes('data-near-limit')).toBe('true')
  })
})
