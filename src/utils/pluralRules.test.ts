import { describe, expect, test } from 'vitest'
import { createI18n } from 'vue-i18n'
import { pluralRules } from './pluralRules'
import ar from '@/locales/ar.json'
import hi from '@/locales/hi.json'
import ru from '@/locales/ru.json'
import sw from '@/locales/sw.json'

function translate(
  locale: 'ar' | 'hi' | 'ru' | 'sw',
  key: string,
  count: number,
) {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { ar, hi, ru, sw },
    pluralRules,
  })

  return i18n.global.t(key, { count, rounds: count, holdDuration: 0.1 }, count)
}

describe('pluralRules', () => {
  /* Arabic: no number for one and two, plural noun for 3–10, singular from 11 */
  test.each([
    { count: 0, expected: 'لم يتم العثور على أي نغمة' },
    { count: 1, expected: 'تم العثور على نغمة واحدة' },
    { count: 2, expected: 'تم العثور على نغمتين' },
    { count: 3, expected: 'تم العثور على 3 نغمات' },
    { count: 8, expected: 'تم العثور على 8 نغمات' },
    { count: 11, expected: 'تم العثور على 11 نغمة' },
    { count: 100, expected: 'تم العثور على 100 نغمة' },
  ])(
    'should count $count detected tones the Arabic way',
    ({ count, expected }) => {
      expect(translate('ar', 'toneDetector.tonesDetected', count)).toBe(
        expected,
      )
    },
  )

  test.each([
    { count: 1, expected: 'تسلسل واحد' },
    { count: 2, expected: 'تسلسلان' },
    { count: 3, expected: '3 تسلسلات' },
    { count: 13, expected: '13 تسلسلًا' },
  ])('should count $count sequences the Arabic way', ({ count, expected }) => {
    expect(translate('ar', 'warmUp.sequencesUnit', count)).toBe(expected)
  })

  test('should use the Swahili plural for more than one sequence', () => {
    expect(translate('sw', 'warmUp.sequencesUnit', 1)).toBe('mfuatano 1')
    expect(translate('sw', 'warmUp.sequencesUnit', 3)).toBe('mifuatano 3')
  })

  test('should keep one and many for Arabic messages with two forms', () => {
    expect(translate('ar', 'singTone.settingsSummary', 1)).toContain(
      'نغمة واحدة',
    )
    expect(translate('ar', 'singTone.settingsSummary', 3)).toContain('3 نغمات')
  })

  test.each([
    { count: 1, expected: '1 последовательность' },
    { count: 3, expected: '3 последовательности' },
    { count: 5, expected: '5 последовательностей' },
    { count: 11, expected: '11 последовательностей' },
    { count: 13, expected: '13 последовательностей' },
  ])('should count $count sequences the Russian way', ({ count, expected }) => {
    expect(translate('ru', 'warmUp.sequencesUnit', count)).toBe(expected)
  })

  test('should keep one and many for Russian messages with two forms', () => {
    expect(translate('ru', 'singTone.settingsSummary', 1)).toContain('1 тон ')
    expect(translate('ru', 'singTone.settingsSummary', 5)).toContain('5 тонов ')
  })

  test('should use the singular verb for one detected tone in Hindi', () => {
    expect(translate('hi', 'toneDetector.tonesDetected', 1)).toBe(
      '1 स्वर पहचाना गया',
    )
    expect(translate('hi', 'toneDetector.tonesDetected', 3)).toBe(
      '3 स्वर पहचाने गए',
    )
  })
})
