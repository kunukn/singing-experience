import type {
  ConcertNote,
  ConcertSlide,
  PitchLine,
  TakeSinging,
} from '@/components/song-analyser/analyzeTake'
import { chordNameOf } from '@/components/tone-detector/toneChord'
import { snapToSemitones } from '@/components/voice-effects/autotune'

import type { TrackTiming } from './tracks'
import { soundingParts } from './trackTiming'

/*
 * How the tracks' notes sit against each other: where each is on the timeline,
 * and what the ones sounding together make. Pure, so the chart only draws.
 */

/* What a cut leaves of a note is dropped below this: too short to hear as one */
const MIN_PIECE_MS = 50
/* Voices never change note at the very same moment. Whatever sounds for less
 * than this is on the way to the next harmony, and naming it would flicker. */
const MIN_HARMONY_MS = 150

const OCTAVE = 12

/* The value most of `values` have. null when all are NaN. */
function mostCommon(values: Float32Array): number | null {
  const counts = new Map<number, number>()
  let best: number | null = null
  for (const value of values) {
    if (Number.isNaN(value)) continue

    const count = (counts.get(value) ?? 0) + 1
    counts.set(value, count)
    if (best === null || count > counts.get(best)!) best = value
  }

  return best
}

/* What a take sings once it is autotuned. The pitch line follows the same rule
 * as the sound does, and a note is the pitch it is on the longest: sung near
 * halfway, that is not always the nearest one. */
export function tuneSinging(singing: TakeSinging): TakeSinging {
  const { startMs: lineStartMs, hopMs } = singing.pitchLine
  const line = snapToSemitones(singing.pitchLine.midi)
  const frameAt = (ms: number) =>
    Math.max(0, Math.ceil((ms - lineStartMs) / hopMs))

  return {
    ...singing,
    notes: singing.notes.map((note) => ({
      ...note,
      midi:
        mostCommon(line.subarray(frameAt(note.startMs), frameAt(note.endMs))) ??
        Math.round(note.midi),
    })),
    slides: singing.slides.map((slide) => ({
      ...slide,
      midi: Math.round(slide.midi),
      endMidi: Math.round(slide.endMidi),
    })),
    pitchLine: { ...singing.pitchLine, midi: line },
  }
}

/* What a take sings once its key is changed */
export function transposeSinging(
  singing: TakeSinging,
  semitones: number,
): TakeSinging {
  if (semitones === 0) return singing

  const { notes, slides, unclear, pitchLine } = singing

  return {
    notes: notes.map((note) => ({ ...note, midi: note.midi + semitones })),
    slides: slides.map((slide) => ({
      ...slide,
      midi: slide.midi + semitones,
      endMidi: slide.endMidi + semitones,
    })),
    unclear: unclear.map((stretch) => ({
      ...stretch,
      midi: stretch.midi === null ? null : stretch.midi + semitones,
    })),
    /* NaN, where there is no pitch, stays NaN */
    pitchLine: {
      ...pitchLine,
      midi: pitchLine.midi.map((midi) => midi + semitones),
    },
  }
}

/* What a track sings, on the shared timeline */
type Placed<T> = T & { slot: number }
export type PlacedNote = Placed<ConcertNote>
export type PlacedSlide = Placed<ConcertSlide>
export type PlacedUnclear = Placed<TakeSinging['unclear'][number]>

/* The parts of a track's notes, slides or unclear stretches that are heard,
 * where they are heard: after its trim, moves and splits */
export function placeSung<T extends { startMs: number; endMs: number }>(
  slot: number,
  sung: readonly T[],
  timing: TrackTiming,
  durationMs: number,
): Placed<T>[] {
  return soundingParts(timing, durationMs).flatMap((part) =>
    sung
      .map((one) => ({
        ...one,
        slot,
        startMs: Math.max(one.startMs, part.startMs) + part.offsetMs,
        endMs: Math.min(one.endMs, part.endMs) + part.offsetMs,
      }))
      .filter(({ startMs, endMs }) => endMs - startMs >= MIN_PIECE_MS),
  )
}

/* An unbroken piece of a track's pitch line on the timeline, one reading every
 * `hopMs` */
export type PlacedCurve = {
  slot: number
  startMs: number
  hopMs: number
  midis: Float32Array
}

/* The parts of a track's pitch line that are heard, where they are heard. It
 * breaks wherever there is no pitch, and at every cut. */
export function placeCurves(
  slot: number,
  { startMs, hopMs, midi }: PitchLine,
  timing: TrackTiming,
  durationMs: number,
): PlacedCurve[] {
  return soundingParts(timing, durationMs).flatMap((part) => {
    const curves: PlacedCurve[] = []
    const first = Math.max(0, Math.ceil((part.startMs - startMs) / hopMs))
    /* Not included: a moved part takes over right where this one ends */
    const last = Math.min(
      midi.length,
      Math.ceil((part.endMs - startMs) / hopMs),
    )

    let from = first
    for (let index = first; index <= last; index++) {
      if (index < last && !Number.isNaN(midi[index])) continue

      /* A line needs two readings */
      if (index - from >= 2) {
        curves.push({
          slot,
          startMs: startMs + from * hopMs + part.offsetMs,
          hopMs,
          midis: midi.subarray(from, index),
        })
      }
      from = index + 1
    }

    return curves
  })
}

/* The pitch of a track's curve at a moment, or null where it has none */
function curvePitchAt(
  curves: readonly PlacedCurve[],
  slot: number,
  ms: number,
): number | null {
  for (const curve of curves) {
    if (curve.slot !== slot) continue

    const index = Math.round((ms - curve.startMs) / curve.hopMs)
    if (index >= 0 && index < curve.midis.length) return curve.midis[index]
  }

  return null
}

export type SoundingVoice = { slot: number; midi: number }

/* What each track sings at a moment, lowest first: its note, or while it slides
 * the pitch it is passing */
export function soundingAt(
  ms: number,
  notes: readonly PlacedNote[],
  slides: readonly PlacedSlide[],
  curves: readonly PlacedCurve[],
): SoundingVoice[] {
  const isAt = (one: { startMs: number; endMs: number }) =>
    ms >= one.startMs && ms < one.endMs
  const midiBySlot = new Map<number, number>()

  for (const { slot } of slides.filter(isAt)) {
    const midi = curvePitchAt(curves, slot, ms)
    if (midi !== null) midiBySlot.set(slot, midi)
  }
  for (const { slot, midi } of notes.filter(isAt)) midiBySlot.set(slot, midi)

  return [...midiBySlot]
    .map(([slot, midi]) => ({ slot, midi }))
    .toSorted((a, b) => a.midi - b.midi)
}

export type NamedVoice = { slot: number; noteMidi: number; cents: number }

/* The note each voice is on, and how far off it. `voices` come lowest first. */
export function nameVoices(voices: readonly SoundingVoice[]): NamedVoice[] {
  const { noteMidis } = describeHarmony(voices.map(({ midi }) => midi))

  return voices.map(({ slot, midi }, index) => ({
    slot,
    noteMidi: noteMidis[index],
    cents: (midi - noteMidis[index]) * 100,
  }))
}

/* How many px of the chart a ms and a semitone take, and a name on it */
export type NameScale = {
  pxPerMs: number
  pxPerSemitone: number
  nameWidth: number
  nameHeight: number
}

/*
 * The notes with room for their name just above them. Left out are notes
 * narrower than the name, and any name that would run into one already there:
 * voices on the same note show it once.
 */
export function notesWithNames(
  notes: readonly PlacedNote[],
  { pxPerMs, pxPerSemitone, nameWidth, nameHeight }: NameScale,
): PlacedNote[] {
  const named: PlacedNote[] = []

  for (const note of notes.toSorted((a, b) => a.startMs - b.startMs)) {
    if ((note.endMs - note.startMs) * pxPerMs < nameWidth) continue

    const isTaken = named.some(
      (other) =>
        (note.startMs - other.startMs) * pxPerMs < nameWidth &&
        Math.abs(note.midi - other.midi) * pxPerSemitone < nameHeight,
    )
    if (!isTaken) named.push(note)
  }

  return named
}

/* A stretch of the timeline through which the same notes sound */
export type Harmony = {
  startMs: number
  endMs: number
  /* Lowest first */
  notes: readonly PlacedNote[]
}

/* Follows on from start to end, silences included. A stretch too short to
 * count belongs to the one after it. */
export function findHarmonies(notes: readonly PlacedNote[]): Harmony[] {
  const edges = [
    ...new Set([0, ...notes.flatMap((note) => [note.startMs, note.endMs])]),
  ].toSorted((a, b) => a - b)
  const harmonies: Harmony[] = []
  let startMs = 0

  for (const [index, endMs] of edges.entries()) {
    if (endMs - startMs < MIN_HARMONY_MS) continue

    /* The last stretch before this edge is what the short ones led up to */
    const lastStartMs = edges[index - 1]
    harmonies.push({
      startMs,
      endMs,
      notes: notes
        .filter((note) => note.startMs <= lastStartMs && note.endMs >= endMs)
        .toSorted((a, b) => a.midi - b.midi),
    })
    startMs = endMs
  }

  return harmonies
}

export type HarmonyName =
  | { kind: 'sameNote' }
  /* 1–12 */
  | { kind: 'interval'; semitones: number }
  | { kind: 'chord'; name: string }

/*
 * The notes of a harmony as whole semitones, and what they make together.
 * `midis` come lowest first. The lowest one is rounded against A440 and the
 * others by their distance from it: rounding each alone could put two voices a
 * hair apart on different notes.
 */
export function describeHarmony(midis: readonly number[]): {
  noteMidis: number[]
  name: HarmonyName | null
} {
  if (midis.length === 0) return { noteMidis: [], name: null }

  const [lowest] = midis
  const steps = midis.map((midi) => Math.round(midi - lowest))
  const noteMidis = steps.map((step) => Math.round(lowest) + step)

  return { noteMidis, name: nameSteps(steps, noteMidis) }
}

/* `steps` are semitones above the lowest voice */
function nameSteps(
  steps: readonly number[],
  noteMidis: readonly number[],
): HarmonyName | null {
  if (steps.length < 2) return null

  /* A note an octave up is the same one again, so it adds nothing to a chord */
  const others = new Set(
    steps.map((step) => step % OCTAVE).filter((step) => step !== 0),
  )
  if (others.size === 0) {
    return steps.some((step) => step > 0)
      ? { kind: 'interval', semitones: OCTAVE }
      : { kind: 'sameNote' }
  }
  if (others.size === 1) return { kind: 'interval', semitones: [...others][0] }

  const name = chordNameOf(noteMidis)

  return name === null ? null : { kind: 'chord', name }
}
