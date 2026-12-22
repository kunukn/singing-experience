import { INTERVAL_KEYS } from '@/utils/intervals'

/* How a key change reads, wherever a singer picks one */
export function useTransposeLabels() {
  const { t, locale } = useI18n()

  const signedFormat = computed(
    () => new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }),
  )
  /* +3, -2 */
  const formatSigned = (value: number) => signedFormat.value.format(value)

  /* +3 semitones, -2 semitones; the key sung has its own words */
  function formatTranspose(semitones: number) {
    if (semitones === 0) return t('voiceEffects.transposeNone')

    return t(
      'voiceEffects.transposeSteps',
      { count: formatSigned(semitones) },
      Math.abs(semitones),
    )
  }

  /* The name a singer knows a move by. The sign already says up or down. */
  function formatInterval(semitones: number) {
    const key = INTERVAL_KEYS[Math.abs(semitones) - 1]

    return key ? t(`voiceEffects.intervals.${key}`) : ''
  }

  /* Both, for a screen reader */
  function describeTranspose(semitones: number) {
    const steps = formatTranspose(semitones)
    const interval = formatInterval(semitones)

    return interval
      ? t('voiceEffects.transposeWithInterval', { steps, interval })
      : steps
  }

  return { formatSigned, formatTranspose, formatInterval, describeTranspose }
}
