// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { startOffsetForMidi, WARM_UP_START_TONE_OPTIONS } from './useWarmUpGame'

function startToneFor(midi: number) {
  const { offset, isClamped } = startOffsetForMidi(midi)
  const option = WARM_UP_START_TONE_OPTIONS.find(
    (startTone) => startTone.offset === offset,
  )

  return { label: option?.label, isClamped }
}

describe('startOffsetForMidi', () => {
  test('should pick the start tone the singer held', () => {
    expect(startToneFor(48)).toEqual({ label: 'C3', isClamped: false })
    expect(startToneFor(40)).toEqual({ label: 'E2', isClamped: false })
    expect(startToneFor(67)).toEqual({ label: 'G4', isClamped: false })
  })

  test('should take the nearest start tone for a note past the list', () => {
    expect(startToneFor(39)).toEqual({ label: 'E2', isClamped: true })
    expect(startToneFor(68)).toEqual({ label: 'G4', isClamped: true })
  })
})
