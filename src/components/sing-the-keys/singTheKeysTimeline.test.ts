import { describe, expect, test } from 'vitest'
import { pianoSpanUnits } from '@/components/piano/pianoLayout'
import { PREVIEW_EDGE_GUTTER_PX } from '@/components/piano/pianoPreview'
import { midiToFrequency, START_TONE_OPTIONS } from '@/utils/noteUtils'
import type { Song } from './singTheKeysSongs'
import { SONG_IDS, SONGS, tonicMidiForRange } from './singTheKeysSongs'
import {
  activeNoteIndexAt,
  aimedNoteIndicesAt,
  BEAT_FLASH_MS,
  beatFlashAt,
  beatPulseAt,
  buildTimeline,
  ENDING_GLIDE_MS,
  endingLaneMsAt,
  KEYBOARD_MIN_SEMITONE_UNIT,
  laneEndViewMs,
  DEFAULT_LOOKAHEAD_MS,
  lookaheadMsFor,
  songMidiRange,
  type TimelineNote,
} from './singTheKeysTimeline'

const C4 = 60

const song: Song = {
  id: 'twinkle',
  difficulty: 'easy',
  bpm: 100,
  meter: { pulseBeats: 1, pulsesPerBar: 4, pickupBeats: 0 },
  notes: [
    { midiOffset: 0, beats: 1 },
    { midiOffset: 7, beats: 0.5, restAfterBeats: 0.5 },
    { midiOffset: -2, beats: 2 },
  ],
}

describe('buildTimeline', () => {
  test('derives the beat length from bpm and speed', () => {
    expect(buildTimeline(song, C4, 1, DEFAULT_LOOKAHEAD_MS).beatMs).toBe(600)
    expect(buildTimeline(song, C4, 0.5, DEFAULT_LOOKAHEAD_MS).beatMs).toBe(1200)
    expect(buildTimeline(song, C4, 1.25, DEFAULT_LOOKAHEAD_MS).beatMs).toBe(480)
  })

  test('lays notes out end to end, with rests shifting the next start', () => {
    const { notes, totalMs } = buildTimeline(song, C4, 1, DEFAULT_LOOKAHEAD_MS)

    expect(notes).toEqual([
      { index: 0, midi: 60, startMs: 0, durationMs: 600 },
      { index: 1, midi: 67, startMs: 600, durationMs: 300 },
      { index: 2, midi: 58, startMs: 1200, durationMs: 1200 },
    ])
    expect(totalMs).toBe(2400)
  })

  /* A rest after the last note would only keep the singer waiting in silence */
  test('ends the song when the last note ends, not after its rest', () => {
    const withClosingRest: Song = {
      ...song,
      notes: [...song.notes, { midiOffset: 0, beats: 1, restAfterBeats: 3 }],
    }
    const { notes, totalMs } = buildTimeline(
      withClosingRest,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )

    expect(totalMs).toBe(3000)
    expect(totalMs).toBe(notes.at(-1)!.startMs + notes.at(-1)!.durationMs)
  })
})

describe('buildTimeline - beat lines', () => {
  test('lays a line every beat with a bar line every 4 in 4/4', () => {
    const { beatLines, beatMs } = buildTimeline(
      SONGS.twinkle,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )
    const downbeat = beatLines.findIndex((line) => line.ms === 0)

    expect(beatLines.slice(downbeat, downbeat + 5)).toEqual([
      { ms: 0, pulseInBar: 0, isBarStart: true },
      { ms: beatMs, pulseInBar: 1, isBarStart: false },
      { ms: 2 * beatMs, pulseInBar: 2, isBarStart: false },
      { ms: 3 * beatMs, pulseInBar: 3, isBarStart: false },
      { ms: 4 * beatMs, pulseInBar: 0, isBarStart: true },
    ])
  })

  test('starts the lines at the lead-in and ends them at the song end', () => {
    const { beatLines, totalMs } = buildTimeline(
      SONGS.twinkle,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )

    /* 3000ms lead-in over a 600ms beat: exactly five count-in lines. */
    expect(beatLines[0].ms).toBe(-DEFAULT_LOOKAHEAD_MS)
    expect(beatLines.at(-1)?.ms).toBe(totalMs)
  })

  test('puts the first bar line after the pickup', () => {
    /* Happy Birthday: the two-eighth pickup fills one beat, so "birth" (note
     * 2) lands on the first bar line. */
    const { beatLines, beatMs, notes } = buildTimeline(
      SONGS.happyBirthday,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )
    const firstBar = beatLines.find((line) => line.isBarStart && line.ms >= 0)

    expect(firstBar?.ms).toBe(beatMs)
    expect(notes[2].startMs).toBe(beatMs)
  })

  test('marks bar lines every 3 beats in 3/4, including the lead-in', () => {
    const { beatLines, beatMs } = buildTimeline(
      SONGS.happyBirthday,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )
    const barLines = beatLines
      .filter((line) => line.isBarStart)
      .map((line) => line.ms)

    expect(barLines.slice(0, 3)).toEqual([
      beatMs - 6 * beatMs,
      beatMs - 3 * beatMs,
      beatMs,
    ])
  })

  test('pulses on the eighth for Für Elise', () => {
    const { beatLines, beatMs } = buildTimeline(
      SONGS.furElise,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )

    expect(beatLines[1].ms - beatLines[0].ms).toBe(beatMs / 2)
  })

  test('scales the line spacing with speed', () => {
    const slow = buildTimeline(
      SONGS.twinkle,
      C4,
      0.5,
      DEFAULT_LOOKAHEAD_MS,
    ).beatLines
    const fast = buildTimeline(
      SONGS.twinkle,
      C4,
      1.25,
      DEFAULT_LOOKAHEAD_MS,
    ).beatLines

    expect(slow[1].ms - slow[0].ms).toBe(1200)
    expect(fast[1].ms - fast[0].ms).toBe(480)
  })
})

describe('buildTimeline - pulse in bar', () => {
  test('counts 1 2 3 across the lead-in and the pickup in 3/4', () => {
    /* Happy Birthday's first downbeat is at 1 beat (600ms); the lead-in lines
     * from −3000ms count back from it. */
    const { beatLines } = buildTimeline(
      SONGS.happyBirthday,
      C4,
      1,
      DEFAULT_LOOKAHEAD_MS,
    )

    expect(beatLines.slice(0, 7).map((line) => line.pulseInBar)).toEqual([
      0, 1, 2, 0, 1, 2, 0,
    ])
    expect(beatLines[6].ms).toBe(600)
  })
})

describe('beatPulseAt', () => {
  const lines = [
    { ms: 0, pulseInBar: 0, isBarStart: true },
    { ms: 600, pulseInBar: 1, isBarStart: false },
    { ms: 1200, pulseInBar: 2, isBarStart: false },
  ]

  test('returns null before the first line', () => {
    expect(beatPulseAt(lines, -1)).toBeNull()
  })

  test.each([
    { elapsedMs: 0, pulseInBar: 0, progress: 0 },
    { elapsedMs: 300, pulseInBar: 0, progress: 0.5 },
    { elapsedMs: 600, pulseInBar: 1, progress: 0 },
    /* After the last line there is no next one to measure against. */
    { elapsedMs: 1500, pulseInBar: 2, progress: 1 },
  ])(
    'is at pulse $pulseInBar, $progress along, at $elapsedMs ms',
    ({ elapsedMs, pulseInBar, progress }) => {
      const pulse = beatPulseAt(lines, elapsedMs)

      expect(pulse?.pulseInBar).toBe(pulseInBar)
      expect(pulse?.progress).toBeCloseTo(progress)
    },
  )
})

describe('beatFlashAt', () => {
  const lines = [
    { ms: 0, pulseInBar: 0, isBarStart: true },
    { ms: 600, pulseInBar: 1, isBarStart: false },
  ]

  test.each([
    { elapsedMs: -1, expected: null },
    { elapsedMs: 0, expected: { intensity: 1, isBarStart: true } },
    {
      elapsedMs: BEAT_FLASH_MS / 2,
      expected: { intensity: 0.5, isBarStart: true },
    },
    { elapsedMs: BEAT_FLASH_MS, expected: null },
    { elapsedMs: 599, expected: null },
    { elapsedMs: 600, expected: { intensity: 1, isBarStart: false } },
  ])('returns $expected at $elapsedMs ms', ({ elapsedMs, expected }) => {
    expect(beatFlashAt(lines, elapsedMs)).toEqual(expected)
  })
})

describe('activeNoteIndexAt', () => {
  const { notes } = buildTimeline(song, C4, 1, DEFAULT_LOOKAHEAD_MS)

  test.each([
    { elapsedMs: -1, expected: null },
    { elapsedMs: 0, expected: 0 },
    { elapsedMs: 599, expected: 0 },
    { elapsedMs: 600, expected: 1 },
    { elapsedMs: 900, expected: null },
    { elapsedMs: 1199, expected: null },
    { elapsedMs: 1200, expected: 2 },
    { elapsedMs: 2399, expected: 2 },
    { elapsedMs: 2400, expected: null },
  ])('returns $expected at $elapsedMs ms', ({ elapsedMs, expected }) => {
    expect(activeNoteIndexAt(notes, elapsedMs)).toBe(expected)
  })
})

describe('aimedNoteIndicesAt', () => {
  /* C4, then C4 again, a rest, G4, and much later one more C4. */
  const notes: TimelineNote[] = [
    { index: 0, midi: 60, startMs: 0, durationMs: 600 },
    { index: 1, midi: 60, startMs: 600, durationMs: 600 },
    { index: 2, midi: 67, startMs: 1800, durationMs: 600 },
    { index: 3, midi: 60, startMs: 2400, durationMs: 600 },
  ]
  const C4_HZ = midiToFrequency(60)
  const G4_HZ = midiToFrequency(67)
  const TOLERANCE_CENTS = 50

  test('lights the first block while it is still falling in the lead-in', () => {
    expect(aimedNoteIndicesAt(notes, -2000, C4_HZ, TOLERANCE_CENTS)).toEqual([
      0,
    ])
  })

  test('lights the due block and the next one when they share a pitch', () => {
    expect(aimedNoteIndicesAt(notes, 100, C4_HZ, TOLERANCE_CENTS)).toEqual([
      0, 1,
    ])
  })

  test('lights only the next block when the singer is already on its pitch', () => {
    expect(aimedNoteIndicesAt(notes, 700, G4_HZ, TOLERANCE_CENTS)).toEqual([2])
  })

  test('lights the next block during a rest', () => {
    expect(aimedNoteIndicesAt(notes, 1500, G4_HZ, TOLERANCE_CENTS)).toEqual([2])
  })

  test('leaves a later block of the same pitch alone', () => {
    /* Note 1 is due and note 2 is next; note 3 is also a C4 but two away. */
    expect(aimedNoteIndicesAt(notes, 700, C4_HZ, TOLERANCE_CENTS)).toEqual([1])
  })

  test('lights nothing more than half a semitone off', () => {
    const sharpHz = C4_HZ * 2 ** (60 / 1200)

    expect(aimedNoteIndicesAt(notes, 100, sharpHz, TOLERANCE_CENTS)).toEqual([])
  })

  test('lights nothing when no pitch is detected', () => {
    expect(aimedNoteIndicesAt(notes, 100, null, TOLERANCE_CENTS)).toEqual([])
  })
})

describe('endingLaneMsAt', () => {
  const path = { fallEndMs: 3000, endingViewMs: 1000 }

  test('should keep falling with the clock until the sound stops', () => {
    expect(endingLaneMsAt(2500, path)).toEqual({
      laneMs: 2500,
      isSettled: false,
    })
  })

  test('should be part-way back, past the linear midpoint, halfway through the glide', () => {
    const { laneMs, isSettled } = endingLaneMsAt(
      3000 + ENDING_GLIDE_MS / 2,
      path,
    )

    /* Ease-out covers 87.5% of the distance in the first half. */
    expect(laneMs).toBeCloseTo(3000 - 2000 * 0.875, 5)
    expect(isSettled).toBe(false)
  })

  test('should settle on the ending view once the glide is over', () => {
    expect(endingLaneMsAt(3000 + ENDING_GLIDE_MS + 50, path)).toEqual({
      laneMs: 1000,
      isSettled: true,
    })
  })
})

describe('songMidiRange', () => {
  test('pads the melody by a semitone and widens to natural notes', () => {
    /* Ode to Joy at C4 spans C4–G4 (60–67); ±1 gives B3–G♯4, and G♯4 widens
     * up to A4. */
    expect(songMidiRange(SONGS.odeToJoy, C4)).toEqual({
      midiMin: 59,
      midiMax: 69,
    })
  })

  test('handles negative offsets', () => {
    /* Happy Birthday at F3 (53): lowest C3 (48), highest C4 (60); ±1 gives
     * B2–C♯4, and C♯4 widens up to D4. */
    expect(songMidiRange(SONGS.happyBirthday, 53)).toEqual({
      midiMin: 47,
      midiMax: 62,
    })
  })
})

describe('KEYBOARD_MIN_SEMITONE_UNIT', () => {
  /* px — the narrowest iPhone (SE, mini), less the page's 16px padding and
   * the keyboard's line gutter on each side. */
  const NARROWEST_IPHONE_KEYBOARD_WIDTH =
    375 - 2 * 16 - 2 * PREVIEW_EDGE_GUTTER_PX

  /* The rule rather than today's numbers: a wider song has to lower the floor
   * or it scrolls on a phone. */
  test('lets every song keyboard fit the narrowest iPhone in every range', () => {
    for (const id of SONG_IDS) {
      for (const { offset } of START_TONE_OPTIONS) {
        const { midiMin, midiMax } = songMidiRange(
          SONGS[id],
          tonicMidiForRange(SONGS[id], offset),
        )

        expect(
          pianoSpanUnits(midiMin, midiMax) * KEYBOARD_MIN_SEMITONE_UNIT,
          `${id} at ${offset}`,
        ).toBeLessThanOrEqual(NARROWEST_IPHONE_KEYBOARD_WIDTH)
      }
    }
  })
})

describe('laneEndViewMs', () => {
  test.each([
    { totalMs: 10_000, expected: 10_000 - DEFAULT_LOOKAHEAD_MS },
    { totalMs: DEFAULT_LOOKAHEAD_MS, expected: 0 },
    { totalMs: 2400, expected: 0 },
  ])('returns $expected for a $totalMs ms song', ({ totalMs, expected }) => {
    expect(laneEndViewMs(totalMs, DEFAULT_LOOKAHEAD_MS)).toBe(expected)
  })

  test('shows a longer last stretch in a taller lane', () => {
    expect(laneEndViewMs(10_000, 4500)).toBe(5500)
  })
})

describe('lookaheadMsFor', () => {
  /* A phone lane keeps its 3 s; the tallest lane looks further ahead at the
   * same fall speed rather than falling faster. */
  test.each([
    { laneHeight: 240, expected: 3000 },
    { laneHeight: 360, expected: 4500 },
  ])(
    'gives $expected ms for a $laneHeight px lane',
    ({ laneHeight, expected }) => {
      expect(lookaheadMsFor(laneHeight)).toBeCloseTo(expected, 5)
    },
  )

  test("starts the beat lines a taller lane's look-ahead before note 0", () => {
    const { beatLines } = buildTimeline(SONGS.twinkle, C4, 1, 4500)

    expect(beatLines[0].ms).toBeGreaterThanOrEqual(-4500)
    expect(beatLines[0].ms).toBeLessThan(-DEFAULT_LOOKAHEAD_MS)
  })
})
