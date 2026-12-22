import type {
  ConcertNote,
  ConcertSlide,
  TakeSinging,
} from '@/components/song-analyser/analyzeTake'
import { mean } from '@/components/song-analyser/takeStats'
import { chordNameOf } from '@/components/tone-detector/toneChord'

import type { TrackTiming } from './tracks'
import { soundingParts } from './trackTiming'

/*
 * How the tracks' notes sit against each other: where each is on the timeline,
 * and what the ones sounding together make. Pure, so the chart only draws.
 */

/* What a cut leaves of a note is dropped below this: too short to hear as one */
const MIN_PIECE_MS = 50
/* Notes nearer than this are the same note, sung by two voices */
const SAME_NOTE_SEMITONES = 0.5
/* One voice handing a note to another overlaps a little. Longer than this and
 * they sing it together. */
const MIN_SHARED_MS = 100
/* Voices never change note at the very same moment. Whatever sounds for less
 * than this is on the way to the next harmony, and naming it would flicker. */
const MIN_HARMONY_MS = 150

const OCTAVE = 12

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

/* Voices on the same note share its row, one stripe each, so none hides
 * another. Stripe 0 is the top one. */
export type StripedNote = PlacedNote & {
  stripeIndex: number
  stripeCount: number
}

/*
 * The voice that sings higher gets the higher stripe. Each stripe still sits at
 * its own pitch, so voices exactly together touch, and a gap between them is
 * how far apart they are.
 */
export function stripeNotes(notes: readonly PlacedNote[]): StripedNote[] {
  const sorted = notes.toSorted((a, b) => a.startMs - b.startMs)
  const groups = new Map(sorted.map((note) => [note, [note]]))

  for (const [index, note] of sorted.entries()) {
    for (const other of sorted.slice(index + 1)) {
      if (other.startMs >= note.endMs) break

      const sharedMs = Math.min(note.endMs, other.endMs) - other.startMs
      if (
        other.slot === note.slot ||
        sharedMs < MIN_SHARED_MS ||
        Math.abs(other.midi - note.midi) >= SAME_NOTE_SEMITONES
      ) {
        continue
      }

      const group = groups.get(note)!
      const otherGroup = groups.get(other)!
      if (group === otherGroup) continue

      group.push(...otherGroup)
      for (const member of otherGroup) groups.set(member, group)
    }
  }

  return sorted.map((note) => {
    const group = groups.get(note)!
    const pitchOf = (slot: number) =>
      mean(group.filter((one) => one.slot === slot).map(({ midi }) => midi))
    const slots = [...new Set(group.map(({ slot }) => slot))].toSorted(
      (a, b) => pitchOf(b) - pitchOf(a),
    )

    return {
      ...note,
      stripeIndex: slots.indexOf(note.slot),
      stripeCount: slots.length,
    }
  })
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
