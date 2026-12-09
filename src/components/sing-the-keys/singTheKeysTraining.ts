import type {
  Song,
  SongDifficulty,
  SongMeter,
  SongNote,
} from './singTheKeysSongs'

/* Sing the Keys — training melodies.
 *
 * Melodic sequences: a short motif repeated from each step of a scale, up an
 * octave and back down — the classic vocal and ear-training drill, longer than
 * a Warm Up pattern and shorter than a song. Most are built from scale degrees,
 * not semitones: the motif keeps its shape in steps of the scale, so do–mi is a
 * major third and re–fa a minor one, as a singer hears it. */

/* Curriculum order, easy first — the order the Song picker lists them in. */
export const TRAINING_IDS = [
  'pentatonicScale',
  'scaleThirds',
  'scaleGroupsOfThree',
  'tonicIntervals',
  'brokenChords',
  'majorMinor',
  'scaleFourths',
  'highDoIntervals',
  'chromaticToSo',
] as const

export type TrainingId = (typeof TRAINING_IDS)[number]

/* Semitones above the tonic for each degree of a scale. */
export const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
/* do re mi so la: no half steps, so the easiest scale to sing in tune */
export const PENTATONIC_SCALE = [0, 2, 4, 7, 9]
/* Every half step */
const CHROMATIC_SCALE = Array.from({ length: 12 }, (_, semitone) => semitone)
const SEMITONES_PER_OCTAVE = 12

/* Scale degree to semitones from the tonic. In the major scale 0 = do,
 * 2 = mi, 7 = high do; degrees past the top carry on into the next octave. */
export function degreeToSemitone(
  degree: number,
  scale: number[] = MAJOR_SCALE,
): number {
  const octave = Math.floor(degree / scale.length)

  return octave * SEMITONES_PER_OCTAVE + scale[degree - octave * scale.length]
}

function inScale(scale: number[], degrees: number[]): number[] {
  return degrees.map((degree) => degreeToSemitone(degree, scale))
}

/* Every degree from `from` to `to`, both included, in either direction. */
function degreesBetween(from: number, to: number): number[] {
  const step = from <= to ? 1 : -1

  return Array.from(
    { length: Math.abs(to - from) + 1 },
    (_, index) => from + index * step,
  )
}

/* The motif (degrees relative to its first note) started on each degree. */
function sequence(motif: number[], startDegrees: number[]): number[] {
  return startDegrees.flatMap((start) => motif.map((step) => start + step))
}

/* A breath every two bars: 3.6 s at 100 bpm in 3/4, short enough for a
 * beginner even at the slowest speed. Without it a drill was one unbroken
 * phrase of 12–29 s at 1×, twice that slowed down. */
const BREATH_EVERY_BARS = 2
/* Taken from the end of the note before the breath, so the next note still
 * comes in on the downbeat: 300 ms at 100 bpm, room for a quick breath. */
const BREATH_BEATS = 0.5

/* Notes in the given rhythm (beats, repeated as a cycle; quarter notes by
 * default). The last note is held to the end of its bar, never over a bar
 * line: a longer ending adds nothing to the drill. Every BREATH_EVERY_BARS
 * bars the note that ends there gives up BREATH_BEATS to a rest. */
function toNotes(
  midiOffsets: number[],
  meter: SongMeter,
  rhythm: number[] = [1],
): SongNote[] {
  const barBeats = meter.pulseBeats * meter.pulsesPerBar
  const beats = midiOffsets.map((_, index) => rhythm[index % rhythm.length])
  const beatsBeforeLast = beats
    .slice(0, -1)
    .reduce((sum, noteBeats) => sum + noteBeats, 0)
  beats[beats.length - 1] = barBeats - (beatsBeforeLast % barBeats)

  let endBeat = 0

  return midiOffsets.map((midiOffset, index) => {
    endBeat += beats[index]
    const isLast = index === midiOffsets.length - 1
    const isBreath = !isLast && endBeat % (BREATH_EVERY_BARS * barBeats) === 0

    return isBreath
      ? {
          midiOffset,
          beats: beats[index] - BREATH_BEATS,
          restAfterBeats: BREATH_BEATS,
        }
      : { midiOffset, beats: beats[index] }
  })
}

const FOUR_FOUR: SongMeter = { pulseBeats: 1, pulsesPerBar: 4, pickupBeats: 0 }
const THREE_FOUR: SongMeter = {
  pulseBeats: 1,
  pulsesPerBar: 3,
  pickupBeats: 0,
}

/* A steady 100 bpm for most drills; the speed select slows it down. */
const TRAINING_BPM = 100

const DO = 0
const HIGH_DO = 7
const PENTATONIC_HIGH_DO = PENTATONIC_SCALE.length
const SO_SEMITONES = 7

const MAJOR_TRIAD = [0, 4, 7, 4, 0]
const MINOR_TRIAD = [0, 3, 7, 3, 0]
/* do, fa, so and do again: the three chords most songs are built from */
const MAJOR_MINOR_ROOTS = [0, 5, 7, 0]

function trainingSong({
  id,
  difficulty,
  meter,
  midiOffsets,
  rhythm,
  bpm = TRAINING_BPM,
}: {
  id: TrainingId
  difficulty: SongDifficulty
  meter: SongMeter
  midiOffsets: number[]
  rhythm?: number[]
  bpm?: number
}): Song {
  return {
    id,
    difficulty,
    bpm,
    meter,
    notes: toNotes(midiOffsets, meter, rhythm),
  }
}

export const TRAINING_SONGS: Record<TrainingId, Song> = {
  /* do-re-mi re-mi-so … so-la-do', then do'-la-so … mi-re-do, on the five
   * notes of the pentatonic scale */
  pentatonicScale: trainingSong({
    id: 'pentatonicScale',
    difficulty: 'easy',
    meter: THREE_FOUR,
    midiOffsets: inScale(PENTATONIC_SCALE, [
      ...sequence([0, 1, 2], degreesBetween(DO, PENTATONIC_HIGH_DO - 2)),
      ...sequence([0, -1, -2], degreesBetween(PENTATONIC_HIGH_DO, DO + 2)),
    ]),
  }),
  /* do-mi re-fa mi-so … la-do', then do'-la ti-so … mi-do */
  scaleThirds: trainingSong({
    id: 'scaleThirds',
    difficulty: 'easy',
    meter: FOUR_FOUR,
    midiOffsets: inScale(MAJOR_SCALE, [
      ...sequence([0, 2], degreesBetween(DO, HIGH_DO - 2)),
      ...sequence([0, -2], degreesBetween(HIGH_DO, DO + 2)),
    ]),
  }),
  /* do-re-mi re-mi-fa … la-ti-do', then do'-ti-la … mi-re-do */
  scaleGroupsOfThree: trainingSong({
    id: 'scaleGroupsOfThree',
    difficulty: 'easy',
    meter: THREE_FOUR,
    midiOffsets: inScale(MAJOR_SCALE, [
      ...sequence([0, 1, 2], degreesBetween(DO, HIGH_DO - 2)),
      ...sequence([0, -1, -2], degreesBetween(HIGH_DO, DO + 2)),
    ]),
  }),
  /* Every interval from do: do-re-do, do-mi-do … do-do'-do */
  tonicIntervals: trainingSong({
    id: 'tonicIntervals',
    difficulty: 'normal',
    meter: THREE_FOUR,
    midiOffsets: inScale(
      MAJOR_SCALE,
      degreesBetween(DO + 1, HIGH_DO).flatMap((top) => [DO, top, DO]),
    ),
  }),
  /* do-mi-so re-fa-la … fa-la-do', then do'-la-fa … so-mi-do */
  brokenChords: trainingSong({
    id: 'brokenChords',
    difficulty: 'normal',
    meter: THREE_FOUR,
    midiOffsets: inScale(MAJOR_SCALE, [
      ...sequence([0, 2, 4], degreesBetween(DO, HIGH_DO - 4)),
      ...sequence([0, -2, -4], degreesBetween(HIGH_DO, DO + 4)),
    ]),
  }),
  /* A major chord, then the minor one on the same note — only the middle note
   * drops a half step: C-E-G-E-C, C-E♭-G-E♭-C. On do, fa, so and do again,
   * each chord over two bars of 3/4. */
  majorMinor: trainingSong({
    id: 'majorMinor',
    difficulty: 'normal',
    meter: THREE_FOUR,
    midiOffsets: MAJOR_MINOR_ROOTS.flatMap((root) =>
      [...MAJOR_TRIAD, ...MINOR_TRIAD].map((semitones) => root + semitones),
    ),
    rhythm: [1, 1, 1, 1, 2],
  }),
  /* do-fa re-so … so-do', then do'-so ti-fa … fa-do. Fa–ti and ti–fa are
   * tritones, the hardest leap in the scale. */
  scaleFourths: trainingSong({
    id: 'scaleFourths',
    difficulty: 'hard',
    meter: FOUR_FOUR,
    midiOffsets: inScale(MAJOR_SCALE, [
      ...sequence([0, 3], degreesBetween(DO, HIGH_DO - 3)),
      ...sequence([0, -3], degreesBetween(HIGH_DO, DO + 3)),
    ]),
  }),
  /* Every interval down from high do: do'-ti-do', do'-la-do' … do'-do-do' */
  highDoIntervals: trainingSong({
    id: 'highDoIntervals',
    difficulty: 'hard',
    meter: THREE_FOUR,
    midiOffsets: inScale(
      MAJOR_SCALE,
      degreesBetween(HIGH_DO - 1, DO).flatMap((bottom) => [
        HIGH_DO,
        bottom,
        HIGH_DO,
      ]),
    ),
  }),
  /* Every half step from do up to so and back: C C♯ D D♯ E F F♯ G … C. A
   * little slower than the rest, as each step is small and easy to drift on. */
  chromaticToSo: trainingSong({
    id: 'chromaticToSo',
    difficulty: 'hard',
    meter: FOUR_FOUR,
    midiOffsets: inScale(CHROMATIC_SCALE, [
      ...degreesBetween(DO, SO_SEMITONES),
      ...degreesBetween(SO_SEMITONES - 1, DO),
    ]),
    bpm: 80,
  }),
}
