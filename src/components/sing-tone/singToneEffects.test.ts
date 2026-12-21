import { describe, expect, test } from 'vitest'
import { HIT_NOTE_MS, hitNoteScale } from './singToneEffects'

describe('hitNoteScale', () => {
  test('keeps the note whole at first and gone at the end', () => {
    expect(hitNoteScale(0)).toBe(1)
    expect(hitNoteScale(HIT_NOTE_MS / 2)).toBe(1)
    expect(hitNoteScale(HIT_NOTE_MS)).toBe(0)
    expect(hitNoteScale(HIT_NOTE_MS + 500)).toBe(0)
  })
})
