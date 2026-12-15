import { describe, expect, test } from 'vitest'
import { C3_MIDI, START_TONE_OPTIONS } from '@/utils/noteUtils'
import {
  DEFAULT_RANGE_OFFSET,
  DEFAULT_SONG_ID,
  DEFAULT_SPEED,
  groupSongIdsByDifficulty,
  isSongId,
  isSpeedOption,
  rangeOffsetForLowestMidi,
  rangeOffsetForVoiceRange,
  SONG_DIFFICULTIES,
  SONG_IDS,
  SONG_KINDS,
  songKindOf,
  SONGS,
  SPEED_OPTIONS,
  sungMidiRange,
  tonicMidiForRange,
  TRAINING_IDS,
  type SongId,
} from './singTheKeysSongs'

describe('singTheKeysSongs', () => {
  test('every song has notes with positive beats', () => {
    for (const id of SONG_IDS) {
      const song = SONGS[id]

      expect(song.id).toBe(id)
      expect(song.bpm, id).toBeGreaterThan(0)
      expect(song.notes.length, id).toBeGreaterThan(0)
      for (const note of song.notes) {
        expect(note.beats, id).toBeGreaterThan(0)
        expect(note.restAfterBeats ?? 0, id).toBeGreaterThanOrEqual(0)
      }
    }
  })

  test('every song has a pickup shorter than a bar', () => {
    for (const id of SONG_IDS) {
      const { pulseBeats, pulsesPerBar, pickupBeats } = SONGS[id].meter

      expect(pulseBeats, id).toBeGreaterThan(0)
      expect(Number.isInteger(pulsesPerBar), id).toBe(true)
      expect(pickupBeats, id).toBeGreaterThanOrEqual(0)
      expect(pickupBeats, id).toBeLessThan(pulseBeats * pulsesPerBar)
    }
  })

  describe('timing rules', () => {
    const MS_PER_MINUTE = 60000
    const beatMs = (id: SongId) => MS_PER_MINUTE / SONGS[id].bpm
    /* Quarter-note beats from the first note to the end, rests included. */
    const totalBeats = (id: SongId) =>
      SONGS[id].notes.reduce(
        (sum, note) => sum + note.beats + (note.restAfterBeats ?? 0),
        0,
      )
    /* Triplet thirds do not add up exactly in floating point. */
    const isWholeNumber = (value: number) =>
      Math.abs(value - Math.round(value)) < 1e-9

    /* The hit line flashes on every pulse. 600 ms at 1× is 480 ms at the
     * fastest speed (1.25×) — safely under the 3 Hz photosensitivity limit
     * that BEAT_FLASH_MS in singTheKeysTimeline.ts relies on. */
    test('every song pulses no faster than every 600 ms', () => {
      for (const id of SONG_IDS) {
        const pulseMs = SONGS[id].meter.pulseBeats * beatMs(id)

        expect(pulseMs, id).toBeGreaterThanOrEqual(600)
      }
    })

    /* Shorter than a fifth of a second is over before a voice settles on it. */
    test('no song has a note shorter than 200 ms', () => {
      for (const id of SONG_IDS) {
        const shortestBeats = Math.min(
          ...SONGS[id].notes.map((note) => note.beats),
        )

        expect(shortestBeats * beatMs(id), id).toBeGreaterThanOrEqual(200)
      }
    })

    test('every song lasts between 10 and 32 seconds', () => {
      for (const id of SONG_IDS) {
        const seconds = (totalBeats(id) * beatMs(id)) / 1000

        expect(seconds, id).toBeGreaterThanOrEqual(10)
        expect(seconds, id).toBeLessThanOrEqual(32)
      }
    })

    /* A song stops on a bar line, or its last bar is short by exactly the
     * pickup. Anything else means a beat was dropped or added in the data. */
    test('every song fills whole bars', () => {
      for (const id of SONG_IDS) {
        const { pulseBeats, pulsesPerBar, pickupBeats } = SONGS[id].meter
        const barBeats = pulseBeats * pulsesPerBar
        const beats = totalBeats(id)

        expect(
          isWholeNumber(beats / barBeats) ||
            isWholeNumber((beats - pickupBeats) / barBeats),
          id,
        ).toBe(true)
      }
    })
  })

  /* Lowest and highest note as semitones from the tonic: the span decides how
   * much of a voice the song needs, and with it the range labels. */
  test('each song spans the semitones its range labels assume', () => {
    const spans = [
      { id: 'maryLamb', lowest: 0, highest: 7 },
      { id: 'frereJacques', lowest: -5, highest: 9 },
      { id: 'londonBridge', lowest: 0, highest: 9 },
      { id: 'jingleBells', lowest: 0, highest: 7 },
      { id: 'greensleeves', lowest: -5, highest: 9 },
      { id: 'mountainKing', lowest: 0, highest: 12 },
      { id: 'habanera', lowest: 0, highest: 12 },
      { id: 'entertainer', lowest: 2, highest: 16 },
      { id: 'oldMacDonald', lowest: -5, highest: 4 },
      { id: 'brahmsLullaby', lowest: 0, highest: 12 },
      { id: 'auldLangSyne', lowest: -5, highest: 9 },
      { id: 'silentNight', lowest: 0, highest: 14 },
      { id: 'canCan', lowest: 0, highest: 12 },
      { id: 'williamTell', lowest: -5, highest: 7 },
      { id: 'swanLake', lowest: -4, highest: 7 },
      { id: 'pachelbelCanon', lowest: -12, highest: 4 },
      { id: 'pachelbelCanonVariation', lowest: -8, highest: 7 },
      { id: 'sakura', lowest: -5, highest: 8 },
      { id: 'moLiHua', lowest: 0, highest: 12 },
      { id: 'laCucaracha', lowest: -5, highest: 9 },
      { id: 'korobeiniki', lowest: 0, highest: 12 },
      { id: 'lammaBada', lowest: -5, highest: 7 },
      { id: 'burungKakatua', lowest: 0, highest: 12 },
      { id: 'shosholoza', lowest: 0, highest: 5 },
      { id: 'arirang', lowest: -5, highest: 4 },
      { id: 'eineKleineNachtmusik', lowest: -5, highest: 7 },
    ] as const

    for (const { id, lowest, highest } of spans) {
      const offsets = SONGS[id].notes.map((note) => note.midiOffset)

      expect(Math.min(...offsets), id).toBe(lowest)
      expect(Math.max(...offsets), id).toBe(highest)
    }
  })

  test('In the Hall of the Mountain King sings its theme twice', () => {
    const { notes } = SONGS.mountainKing
    const half = notes.length / 2

    expect(notes.slice(half)).toEqual(notes.slice(0, half))
  })

  test('Habanera slides from the upper tonic down to the lower', () => {
    expect(SONGS.habanera.notes[0].midiOffset).toBe(12)
    expect(SONGS.habanera.notes.at(-1)?.midiOffset).toBe(0)
  })

  describe('difficulty groups', () => {
    /* A named scale keeps its conventional order — "Vertical Ordering" in
     * design-rules.md exempts it from largest-first. */
    test('returns the groups easy first', () => {
      const difficulties = groupSongIdsByDifficulty().map(
        (group) => group.difficulty,
      )

      expect(difficulties).toEqual(['easy', 'normal', 'hard'])
      expect(difficulties).toEqual([...SONG_DIFFICULTIES])
    })

    test('puts every song in exactly one group of one side', () => {
      const groupedIds = SONG_KINDS.flatMap((kind) =>
        groupSongIdsByDifficulty(kind).flatMap((group) => group.songIds),
      )

      expect(groupedIds.toSorted()).toEqual([...SONG_IDS].toSorted())
    })

    test('puts the training drills on the training side only', () => {
      const trainingIds = groupSongIdsByDifficulty('training').flatMap(
        (group) => group.songIds,
      )

      expect(trainingIds.toSorted()).toEqual([...TRAINING_IDS].toSorted())
      for (const id of SONG_IDS) {
        expect(songKindOf(id), id).toBe(
          trainingIds.includes(id) ? 'training' : 'songs',
        )
      }
    })

    /* Drills build on each other, so the picker keeps their practice order */
    test('keeps the training drills in practice order', () => {
      const trainingIds = groupSongIdsByDifficulty('training').flatMap(
        (group) => group.songIds,
      )

      expect(trainingIds).toEqual([...TRAINING_IDS])
    })

    /* An empty group would leave a header with nothing under it. */
    test('has at least one song of every difficulty', () => {
      for (const difficulty of SONG_DIFFICULTIES) {
        const group = groupSongIdsByDifficulty().find(
          (candidate) => candidate.difficulty === difficulty,
        )

        expect(group?.songIds.length, difficulty).toBeGreaterThan(0)
      }
    })

    /* Semitones above the tonic that belong to the major scale. A note outside
     * it is harder to pitch, so such a tune does not belong under Easy. */
    const MAJOR_SCALE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11])
    const SEMITONES_PER_OCTAVE = 12

    test('keeps easy songs inside the major scale', () => {
      const easyIds = SONG_IDS.filter((id) => SONGS[id].difficulty === 'easy')

      for (const id of easyIds) {
        const outOfScale = SONGS[id].notes
          .map(
            ({ midiOffset }) =>
              /* Positive modulo: offsets below the tonic are negative. */
              ((midiOffset % SEMITONES_PER_OCTAVE) + SEMITONES_PER_OCTAVE) %
              SEMITONES_PER_OCTAVE,
          )
          .filter((semitone) => !MAJOR_SCALE_SEMITONES.has(semitone))

        expect(outOfScale, id).toEqual([])
      }
    })
  })

  test('Twinkle Twinkle has 42 notes and ends on the tonic', () => {
    expect(SONGS.twinkle.notes).toHaveLength(42)
    expect(SONGS.twinkle.notes.at(-1)?.midiOffset).toBe(0)
  })

  test('Für Elise opens on the E–D♯ trill', () => {
    const opening = SONGS.furElise.notes
      .slice(0, 5)
      .map((note) => note.midiOffset)

    expect(opening).toEqual([19, 18, 19, 18, 19])
  })

  test('Happy Birthday starts a fifth below the tonic', () => {
    expect(SONGS.happyBirthday.notes[0].midiOffset).toBe(-5)
  })

  test('the default song and speed are valid options', () => {
    expect(isSongId(DEFAULT_SONG_ID)).toBe(true)
    expect(isSpeedOption(DEFAULT_SPEED)).toBe(true)
    expect(isSongId('nope')).toBe(false)
    expect(isSpeedOption(3)).toBe(false)
  })

  /* "Vertical Ordering" in design-rules.md: largest value at the top. */
  test('SPEED_OPTIONS is listed largest first', () => {
    expect([...SPEED_OPTIONS]).toEqual(
      [...SPEED_OPTIONS].toSorted((a, b) => b - a),
    )
  })

  describe('song range', () => {
    const rangeMidpoint = (id: (typeof SONG_IDS)[number], offset: number) => {
      const song = SONGS[id]
      const { lowestMidi, highestMidi } = sungMidiRange(
        song,
        tonicMidiForRange(song, offset),
      )

      return (lowestMidi + highestMidi) / 2
    }

    /* Each option centres the song where the same Do-Re-Mi start tone's
     * one-octave scale is centred (6 semitones up), within the half-semitone
     * rounding an odd span needs. */
    test('every song is centred on the option', () => {
      for (const id of SONG_IDS) {
        for (const { offset } of START_TONE_OPTIONS) {
          const scaleMidpoint = C3_MIDI + offset + 6

          expect(
            Math.abs(rangeMidpoint(id, offset) - scaleMidpoint),
            `${id} at ${offset}`,
          ).toBeLessThanOrEqual(0.5)
        }
      }
    })

    /* "Vertical Ordering" in design-rules.md: a range sorts on its midpoint. */
    test('every song runs its options high to low by midpoint', () => {
      for (const id of SONG_IDS) {
        const midpoints = START_TONE_OPTIONS.map(({ offset }) =>
          rangeMidpoint(id, offset),
        )

        expect(midpoints, id).toEqual(midpoints.toSorted((a, b) => b - a))
      }
    })

    test('the default puts Für Elise at F3–A4', () => {
      const song = SONGS.furElise
      const tonicMidi = tonicMidiForRange(song, DEFAULT_RANGE_OFFSET)

      expect(sungMidiRange(song, tonicMidi)).toEqual({
        lowestMidi: 53,
        highestMidi: 69,
      })
    })
  })

  describe('rangeOffsetForLowestMidi', () => {
    test('every song maps every option back from its lowest note', () => {
      for (const id of SONG_IDS) {
        const song = SONGS[id]

        for (const { offset } of START_TONE_OPTIONS) {
          const { lowestMidi } = sungMidiRange(
            song,
            tonicMidiForRange(song, offset),
          )

          expect(
            rangeOffsetForLowestMidi(song, lowestMidi),
            `${id} at ${offset}`,
          ).toEqual({ offset, isClamped: false })
        }
      }
    })

    test('a sung A3 puts Mary Had a Little Lamb at A3–E4', () => {
      const song = SONGS.maryLamb
      const { offset } = rangeOffsetForLowestMidi(song, 57) // A3

      expect(sungMidiRange(song, tonicMidiForRange(song, offset))).toEqual({
        lowestMidi: 57,
        highestMidi: 64, // E4
      })
    })

    test('clamps a note below or above the picker to the nearest option', () => {
      const song = SONGS.maryLamb
      const offsets = START_TONE_OPTIONS.map((option) => option.offset)

      expect(rangeOffsetForLowestMidi(song, 20)).toEqual({
        offset: Math.min(...offsets),
        isClamped: true,
      })
      expect(rangeOffsetForLowestMidi(song, 100)).toEqual({
        offset: Math.max(...offsets),
        isClamped: true,
      })
    })
  })

  describe('rangeOffsetForVoiceRange', () => {
    /* A2–A4: its middle, A3, is well inside the picker, so nothing clamps */
    const voiceRange = { midiMin: 45, midiMax: 69 }

    test('every song sits in the middle of the singer range', () => {
      const offset = rangeOffsetForVoiceRange(voiceRange)

      for (const id of SONG_IDS) {
        const song = SONGS[id]
        const { lowestMidi, highestMidi } = sungMidiRange(
          song,
          tonicMidiForRange(song, offset),
        )
        const roomBelow = lowestMidi - voiceRange.midiMin
        const roomAbove = voiceRange.midiMax - highestMidi

        /* An odd song span can't split evenly, so one side may get a
         * semitone more */
        expect(Math.abs(roomBelow - roomAbove), id).toBeLessThanOrEqual(1)
      }
    })

    test('clamps a range beyond the picker to the nearest option', () => {
      const offsets = START_TONE_OPTIONS.map((option) => option.offset)

      expect(rangeOffsetForVoiceRange({ midiMin: 24, midiMax: 36 })).toBe(
        Math.min(...offsets),
      )
      expect(rangeOffsetForVoiceRange({ midiMin: 84, midiMax: 96 })).toBe(
        Math.max(...offsets),
      )
    })
  })
})
