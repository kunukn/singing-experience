import { SPEED_AS_SUNG, SPEED_MAX, SPEED_MIN, SPEED_STEP } from './voiceEffects'

/* How a speed reads, wherever a singer picks one: 0.75×, 1.5×, as a multiple of
 * the speed sung, the way players show it */
export function useSpeedLabels() {
  const { t, locale } = useI18n()

  const speedFormat = computed(
    () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }),
  )

  function formatSpeed(percent: number) {
    return t('voiceEffects.speedValue', {
      speed: speedFormat.value.format(percent / SPEED_AS_SUNG),
    })
  }

  /* Every width a readout can take, to stack so it never changes width */
  const speedSizers = computed(() =>
    Array.from(
      { length: (SPEED_MAX - SPEED_MIN) / SPEED_STEP + 1 },
      (_, index) => formatSpeed(SPEED_MIN + index * SPEED_STEP),
    ),
  )

  return { formatSpeed, speedSizers }
}
