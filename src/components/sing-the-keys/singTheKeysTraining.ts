import type {
  Song,
  SongDifficulty,
  SongMeter,
  SongNote,
} from './singTheKeysSongs'

/* Sing the Keys — training melodies.
 *
 * Melodic sequences: a short motif repeated from each step of the major scale,
 * up an octave and back down — the classic vocal and ear-training drill, longer
 * than a Warm Up pattern and shorter than a song. They are built from scale
 * degrees, not semitones: the motif keeps its shape in steps of the scale, so
 * do–mi is a major third and re–fa a minor one, as a singer hears it. */

/* Curriculum order, easy first — the order the Song picker lists them in. */
export const TRAINING_IDS = [
  'scaleThirds',
  'scaleGroupsOfThree',
  'tonicIntervals',
  'brokenChords',
  'scaleFourths',
  'highDoIntervals',
] as const

export type TrainingId = (typeof TRAINING_IDS)[number]

/* Semitones above the tonic for each degree of the major scale. */
const MAJOR_SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11]
const DEGREES_PER_OCTAVE = MAJOR_SCALE_SEMITONES.length
const SEMITONES_PER_OCTAVE = 12

/* Scale degree to semitones from the tonic: 0 = do, 2 = mi, 7 = high do. */
export function degreeToSemitone(degree: number): number {
  const octave = Math.floor(degree / DEGREES_PER_OCTAVE)

  return (
    octave * SEMITONES_PER_OCTAVE +
    MAJOR_SCALE_SEMITONES[degree - octave * DEGREES_PER_OCTAVE]
  )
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

/* The shortest final note, in beats: a one-beat last note sounds cut off. */
const MIN_FINAL_BEATS = 2

/* One quarter note per degree; the last note is held to the end of the bar,
 * and over a further bar when that would leave it shorter than two beats. */
function degreesToNotes(degrees: number[], meter: SongMeter): SongNote[] {
  const barBeats = meter.pulseBeats * meter.pulsesPerBar
  const beatsBeforeLast = degrees.length - 1
  let finalBeats = barBeats - (beatsBeforeLast % barBeats)
  if (finalBeats < MIN_FINAL_BEATS) finalBeats += barBeats

  return degrees.map((degree, index) => ({
    midiOffset: degreeToSemitone(degree),
    beats: index === degrees.length - 1 ? finalBeats : 1,
  }))
}

const FOUR_FOUR: SongMeter = { pulseBeats: 1, pulsesPerBar: 4, pickupBeats: 0 }
const THREE_FOUR: SongMeter = {
  pulseBeats: 1,
  pulsesPerBar: 3,
  pickupBeats: 0,
}

/* A steady 100 bpm for every drill; the speed select slows it down. */
const TRAINING_BPM = 100

const DO = 0
const HIGH_DO = 7

function trainingSong(
  id: TrainingId,
  difficulty: SongDifficulty,
  meter: SongMeter,
  degrees: number[],
): Song {
  return {
    id,
    difficulty,
    bpm: TRAINING_BPM,
    meter,
    notes: degreesToNotes(degrees, meter),
  }
}

export const TRAINING_SONGS: Record<TrainingId, Song> = {
  /* do-mi re-fa mi-so … la-do', then do'-la ti-so … mi-do */
  scaleThirds: trainingSong('scaleThirds', 'easy', FOUR_FOUR, [
    ...sequence([0, 2], degreesBetween(DO, HIGH_DO - 2)),
    ...sequence([0, -2], degreesBetween(HIGH_DO, DO + 2)),
  ]),
  /* do-re-mi re-mi-fa … la-ti-do', then do'-ti-la … mi-re-do */
  scaleGroupsOfThree: trainingSong('scaleGroupsOfThree', 'easy', THREE_FOUR, [
    ...sequence([0, 1, 2], degreesBetween(DO, HIGH_DO - 2)),
    ...sequence([0, -1, -2], degreesBetween(HIGH_DO, DO + 2)),
  ]),
  /* Every interval from do: do-re-do, do-mi-do … do-do'-do */
  tonicIntervals: trainingSong(
    'tonicIntervals',
    'normal',
    THREE_FOUR,
    degreesBetween(DO + 1, HIGH_DO).flatMap((top) => [DO, top, DO]),
  ),
  /* do-mi-so re-fa-la … fa-la-do', then do'-la-fa … so-mi-do */
  brokenChords: trainingSong('brokenChords', 'normal', THREE_FOUR, [
    ...sequence([0, 2, 4], degreesBetween(DO, HIGH_DO - 4)),
    ...sequence([0, -2, -4], degreesBetween(HIGH_DO, DO + 4)),
  ]),
  /* do-fa re-so … so-do', then do'-so ti-fa … fa-do. Fa–ti and ti–fa are
   * tritones, the hardest leap in the scale. */
  scaleFourths: trainingSong('scaleFourths', 'hard', FOUR_FOUR, [
    ...sequence([0, 3], degreesBetween(DO, HIGH_DO - 3)),
    ...sequence([0, -3], degreesBetween(HIGH_DO, DO + 3)),
  ]),
  /* Every interval down from high do: do'-ti-do', do'-la-do' … do'-do-do' */
  highDoIntervals: trainingSong(
    'highDoIntervals',
    'hard',
    THREE_FOUR,
    degreesBetween(HIGH_DO - 1, DO).flatMap((bottom) => [
      HIGH_DO,
      bottom,
      HIGH_DO,
    ]),
  ),
}
