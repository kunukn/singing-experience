// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { effectScope, ref } from 'vue'
import { formatSignedCents, useLiveCents } from './useLiveCents'

const A3_MIDI = 57

describe('formatSignedCents', () => {
  test.each([
    { cents: 12, expected: '+12¢' },
    { cents: -7, expected: '-7¢' },
    /* Small deviations are spelled out exactly, not rounded to "about zero" */
    { cents: 2, expected: '+2¢' },
    { cents: -1, expected: '-1¢' },
    { cents: 0, expected: '0¢' },
  ])('formats $cents as "$expected"', ({ cents, expected }) => {
    expect(formatSignedCents(cents)).toBe(expected)
  })
})

describe('useLiveCents', () => {
  test('should follow the live note and go blank on silence', () => {
    const midi = ref<number | null>(57.12)
    const scope = effectScope()
    const { liveCents, liveCentsText, liveCentsColor } = scope.run(() =>
      useLiveCents(midi),
    )!

    expect(liveCents.value).toBe(12)
    expect(liveCentsText.value).toBe('+12¢')
    expect(liveCentsColor.value).toBeDefined()

    midi.value = null

    expect(liveCents.value).toBe(null)
    expect(liveCentsText.value).toBe('')
    expect(liveCentsColor.value).toBeUndefined()
    scope.stop()
  })

  test('should give negative cents for a flat note', () => {
    const scope = effectScope()
    const { liveCentsText } = scope.run(() => useLiveCents(() => 56.93))!

    expect(liveCentsText.value).toBe('-7¢')
    scope.stop()
  })

  test('should spell out a small deviation exactly', () => {
    /* 100 cents to a semitone */
    const scope = effectScope()
    const { liveCents, liveCentsText } = scope.run(() =>
      useLiveCents(A3_MIDI + 0.02),
    )!

    expect(liveCents.value).toBe(2)
    expect(liveCentsText.value).toBe('+2¢')
    scope.stop()
  })
})
