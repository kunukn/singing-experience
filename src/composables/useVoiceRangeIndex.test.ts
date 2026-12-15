// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { DEFAULT_RANGE_INDEX, VOICE_RANGES } from '@/constants/voiceRanges'
import { useVoiceRangeIndex } from './useVoiceRangeIndex'

const STORAGE_KEY = 'test.rangeIndex'

const indexOfLabelKey = (labelKey: string) =>
  VOICE_RANGES.findIndex((range) => range.labelKey === labelKey)

describe('useVoiceRangeIndex', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test('falls back to the default when nothing is stored', () => {
    expect(useVoiceRangeIndex(STORAGE_KEY).value).toBe(DEFAULT_RANGE_INDEX)
  })

  test('resolves a labelKey saved on an earlier visit to its current index', async () => {
    useVoiceRangeIndex(STORAGE_KEY).value = indexOfLabelKey('voiceRanges.bass')
    await nextTick()

    expect(useVoiceRangeIndex(STORAGE_KEY).value).toBe(
      indexOfLabelKey('voiceRanges.bass'),
    )
  })

  test('persists the labelKey, not the index', async () => {
    const rangeIndex = useVoiceRangeIndex(STORAGE_KEY)
    rangeIndex.value = indexOfLabelKey('voiceRanges.duet')
    await nextTick()

    expect(localStorage.getItem(STORAGE_KEY)).toBe('voiceRanges.duet')
  })

  /* Legacy numeric index 10 = 'voiceRanges.everyone' in the shipped order. */
  test('migrates a legacy numeric index to its labelKey', async () => {
    localStorage.setItem(STORAGE_KEY, '10')
    const rangeIndex = useVoiceRangeIndex(STORAGE_KEY)
    await nextTick()

    expect(VOICE_RANGES[rangeIndex.value].labelKey).toBe('voiceRanges.everyone')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('voiceRanges.everyone')
  })

  test('falls back to the default for an unknown stored value', () => {
    localStorage.setItem(STORAGE_KEY, 'voiceRanges.removedLongAgo')

    expect(useVoiceRangeIndex(STORAGE_KEY).value).toBe(DEFAULT_RANGE_INDEX)
  })

  test('uses defaultLabelKey when nothing is stored', () => {
    const rangeIndex = useVoiceRangeIndex(STORAGE_KEY, {
      defaultLabelKey: 'voiceRanges.full',
    })

    expect(rangeIndex.value).toBe(indexOfLabelKey('voiceRanges.full'))
  })

  test('uses defaultLabelKey for an unknown stored value', () => {
    localStorage.setItem(STORAGE_KEY, 'voiceRanges.removedLongAgo')

    const rangeIndex = useVoiceRangeIndex(STORAGE_KEY, {
      defaultLabelKey: 'voiceRanges.full',
    })

    expect(rangeIndex.value).toBe(indexOfLabelKey('voiceRanges.full'))
  })

  test('falls back to the app default for an unknown defaultLabelKey', () => {
    const rangeIndex = useVoiceRangeIndex(STORAGE_KEY, {
      defaultLabelKey: 'voiceRanges.removedLongAgo',
    })

    expect(rangeIndex.value).toBe(DEFAULT_RANGE_INDEX)
  })
})
