import { beforeEach, describe, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { useMyVoiceRange } from '@/composables/useMyVoiceRange'
import { midiToNoteLabel } from '@/utils/noteUtils'
import { DEFAULT_MY_VOICE_RANGE } from '@/utils/normalizeVoiceRange'
import { VOICE_RANGE_GROUP_ORDER, VOICE_RANGES } from './voiceRanges'

const VOICE_TYPE_LABEL_KEYS = VOICE_RANGES.filter(
  (range) => range.group === 'voiceTypes',
).map((range) => range.labelKey)

/* The same six low to high — the stack a focusVoices list has to be a run of.
 * VOICE_TYPE_LABEL_KEYS is in declaration order, which runs the other way. */
const VOICE_TYPES_LOW_TO_HIGH = VOICE_RANGES.filter(
  (range) => range.group === 'voiceTypes',
)
  .toSorted((a, b) => a.midiMin - b.midiMin)
  .map((range) => range.labelKey)

/* Ranges that mean "everything" rather than a particular tessitura. They sit
 * below the pitch-ordered entries instead of competing with them on midpoint. */
const CATCH_ALL_LABEL_KEYS = new Set(['voiceRanges.choir', 'voiceRanges.full'])

const midpointOf = (range: (typeof VOICE_RANGES)[number]) =>
  (range.midiMin + range.midiMax) / 2

const rangesIn = (groupId: string) =>
  VOICE_RANGES.filter((range) => range.group === groupId)

describe('VOICE_RANGES', () => {
  /*
   * noteRange and the MIDI numbers are two hand-maintained facts about the same
   * span, and noteRange is what a singer reads in the range select, the sing-tone
   * header and both game summaries. Nothing else in the app cross-checks them, so
   * an edit to one without the other would ship a label that quietly lies.
   */
  /* Not My range: it builds its label from its MIDI span, so the two cannot
   * drift apart. Its own tests are at the bottom of this file. */
  test('every noteRange matches its MIDI span', () => {
    for (const range of VOICE_RANGES.filter((r) => r.group !== 'mine')) {
      const from = midiToNoteLabel(range.midiMin).label
      const to = midiToNoteLabel(range.midiMax).label

      /* En dash U+2013, as every entry uses */
      expect(range.noteRange, range.labelKey).toBe(`${from}–${to}`)
    }
  })

  test('every range spans from low to high', () => {
    for (const range of VOICE_RANGES) {
      expect(range.midiMax).toBeGreaterThan(range.midiMin)
    }
  })

  test('every focusVoices entry names a real voice type', () => {
    for (const range of VOICE_RANGES) {
      for (const labelKey of range.focusVoices ?? []) {
        expect(VOICE_TYPE_LABEL_KEYS).toContain(labelKey)
      }
    }
  })

  /*
   * A focus list names the two ends of a span, so it has to carry everything in
   * between. Tenor–Soprano shipped naming only its endpoints, which hid Alto
   * and Mezzo-Soprano from the ribbon even though C3–C6 contains both whole.
   */
  test('focusVoices is an uninterrupted run of voice types', () => {
    for (const range of VOICE_RANGES) {
      if (!range.focusVoices) continue

      const positions = range.focusVoices
        .map((labelKey) => VOICE_TYPES_LOW_TO_HIGH.indexOf(labelKey))
        .toSorted((a, b) => a - b)
      const lowest = positions[0]
      const run = Array.from(
        { length: positions[positions.length - 1] - lowest + 1 },
        (_, offset) => lowest + offset,
      )

      expect(positions).toEqual(run)
    }
  })

  test('labelKeys are unique', () => {
    const labelKeys = VOICE_RANGES.map((range) => range.labelKey)

    expect(new Set(labelKeys).size).toBe(labelKeys.length)
  })
})

/*
 * The selector sits next to a chart that draws high notes at the top, so its
 * options read the same way down the list — see "Vertical Ordering" in
 * design-rules.md. Asserted as a rule rather than a snapshot of today's order,
 * so a range added in the wrong place fails here instead of shipping.
 */
describe('VOICE_RANGES ordering', () => {
  test('every group runs its options high to low', () => {
    for (const groupId of VOICE_RANGE_GROUP_ORDER) {
      const midpoints = rangesIn(groupId)
        .filter((range) => !CATCH_ALL_LABEL_KEYS.has(range.labelKey))
        .map(midpointOf)

      expect(midpoints, groupId).toEqual([...midpoints].sort((a, b) => b - a))
    }
  })

  /* Both catch-alls are wide ranges, so that is the one group with something
   * to order them against. */
  test('wide catch-alls come after every pitch-ordered option', () => {
    const isCatchAll = rangesIn('wide').map((range) =>
      CATCH_ALL_LABEL_KEYS.has(range.labelKey),
    )
    const firstCatchAll = isCatchAll.indexOf(true)

    expect(isCatchAll.filter(Boolean)).toHaveLength(CATCH_ALL_LABEL_KEYS.size)
    expect(isCatchAll.slice(firstCatchAll).every(Boolean)).toBe(true)
  })

  test('groups appear in VOICE_RANGE_GROUP_ORDER, uninterrupted', () => {
    const groupsInArrayOrder = VOICE_RANGES.map((range) => range.group).filter(
      (group, index, all) => group !== all[index - 1],
    )

    expect(groupsInArrayOrder).toEqual([...VOICE_RANGE_GROUP_ORDER])
  })
})

/*
 * My range is the one entry whose span is not written in this file: its MIDI
 * numbers and label are getters over the stored range. Every program reads it
 * through VOICE_RANGES[rangeIndex], so the entry itself has to follow an edit.
 */
describe('VOICE_RANGES - My range', () => {
  const myRange = VOICE_RANGES.find(
    (range) => range.labelKey === 'voiceRanges.myRange',
  )!
  const { setMyVoiceRange } = useMyVoiceRange()

  /* The stored range is one module-level ref, which clearing localStorage does
   * not reach, so it goes back through its setter. The write to storage lands
   * a tick later; clearing after it leaves both as a new singer has them. */
  beforeEach(async () => {
    setMyVoiceRange(
      DEFAULT_MY_VOICE_RANGE.midiMin,
      DEFAULT_MY_VOICE_RANGE.midiMax,
    )
    await nextTick()
    localStorage.clear()
  })

  test('should start out as G3–G4, the same as Everyone', async () => {
    /* Loaded afresh, so the range is read from the empty storage rather than
     * left over from the reset above */
    vi.resetModules()
    const { VOICE_RANGES: freshRanges } = await import('./voiceRanges')
    const freshMyRange = freshRanges.find(
      (range) => range.labelKey === 'voiceRanges.myRange',
    )!

    expect(freshMyRange.noteRange).toBe('G3–G4')
  })

  test('should follow the stored range', () => {
    setMyVoiceRange(43, 71)

    expect(myRange.midiMin).toBe(43)
    expect(myRange.midiMax).toBe(71)
    expect(myRange.noteRange).toBe('G2–B4')
  })

  test('should spell accidentals with the sharp glyph, as the charts do', () => {
    /* MIDI 42 is F♯2 and 70 is A♯4 */
    setMyVoiceRange(42, 70)

    expect(myRange.noteRange).toBe('F♯2–A♯4')
  })
})
