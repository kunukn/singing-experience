import {
  DEFAULT_RANGE_OFFSET,
  rangeOffsetForVoiceRange,
} from './singTheKeysSongs'

/* The star Song range: the middle of the singer's own range once the Voice Range
 * Finder has one, the app default until then. Seeds a new singer's pick and
 * marks the option in the picker. */
export function useRecommendedRangeOffset() {
  const { myVoiceRange, hasFoundVoiceRange } = useMyVoiceRange()

  const recommendedRangeOffset = computed(() =>
    hasFoundVoiceRange.value
      ? rangeOffsetForVoiceRange(myVoiceRange.value)
      : DEFAULT_RANGE_OFFSET,
  )

  return { recommendedRangeOffset, hasFoundVoiceRange }
}
