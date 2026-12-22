import {
  MAX_PITCH_HZ,
  MIN_CLARITY,
  MIN_PITCH_HZ,
} from '@/components/song-analyser/analyzeTake'
import {
  createFrameTracker,
  createPitchTrack,
  frameIndexAt,
  type PitchTrack,
  type TakeSource,
} from '@/components/song-analyser/pitchTrack'
import { findSoundGateDb } from '@/components/song-analyser/soundGate'
import { frequencyToMidi } from '@/utils/noteUtils'

import type { SemitoneCurve } from './pitchShift'

/* Where there's no note to follow (breaths, consonants, silence) the grains
 * keep this spacing and the sound passes through as it was: 10 ms is about
 * the period of a 100 Hz voice, so the grain size barely changes at the edge
 * of a note. */
const UNVOICED_PERIOD_SECONDS = 0.01
/* A sung note stays on its target until it drifts this far, in semitones,
 * from it. Past 0.5 the nearer note wins; the extra 0.1 stops a note sung
 * right between two from flipping back and forth every frame. */
const KEEP_TARGET_SEMITONES = 0.6

/* About an octave down, the grains are laid so far apart that they no longer
 * overlap (see grainGap). It comes in from just past 11 semitones down, so
 * every whole key above the octave is left as it is, to a full octave. */
const GAP_START_RATIO = 2 ** (-11.1 / 12)
const GAP_FULL_RATIO = 0.5

/* How each pitch-track frame should be retuned: a period in seconds and a
 * pitch ratio, 1 where nothing is sung. */
type Retune = { periodSeconds: Float32Array; ratio: Float32Array }

/* Per pitch-track frame, as MIDI: the pitch sung and the semitone it is
 * snapped to. Both NaN where nothing is sung. */
export type RetuneTargets = { sungMidi: Float32Array; targetMidi: Float32Array }

/* The semitone each pitch is snapped to: the nearest, once it has drifted far
 * enough from the last. NaN, where nothing is sung, stays NaN. */
export function snapToSemitones(sungMidi: Float32Array): Float32Array {
  let target = Number.NaN

  return sungMidi.map((midi) => {
    if (Number.isNaN(midi)) target = Number.NaN
    else if (!(Math.abs(midi - target) <= KEEP_TARGET_SEMITONES)) {
      target = Math.round(midi)
    }

    return target
  })
}

/* Where each sung frame goes: the nearest semitone, the hard "robot" autotune.
 * The notes map draws these too, so what it shows is what is heard. */
export function findRetuneTargets(track: PitchTrack): RetuneTargets {
  const soundGateDb = findSoundGateDb(track.rmsDb)
  const sungMidi = new Float32Array(track.frameCount).fill(Number.NaN)

  for (let frame = 0; frame < track.frameCount; frame++) {
    const hz = track.hz[frame]
    const isSung =
      track.rmsDb[frame] >= soundGateDb &&
      track.clarity[frame] >= MIN_CLARITY &&
      hz >= MIN_PITCH_HZ &&
      hz <= MAX_PITCH_HZ

    if (isSung) sungMidi[frame] = frequencyToMidi(hz)
  }

  return { sungMidi, targetMidi: snapToSemitones(sungMidi) }
}

/* What the retune does to every sung frame: snap it to the nearest
 * semitone (the hard "robot" autotune), move it by `transpose` semitones, or
 * both. Both together are one ratio, so the take is cut into grains once. */
export type RetuneOptions = { isAutotuneOn: boolean; transpose: number }

export function planRetune(
  track: PitchTrack,
  { isAutotuneOn, transpose }: RetuneOptions,
): Retune {
  const { sungMidi, targetMidi } = findRetuneTargets(track)
  const periodSeconds = new Float32Array(track.frameCount)
  const ratio = new Float32Array(track.frameCount)

  for (let frame = 0; frame < track.frameCount; frame++) {
    if (Number.isNaN(sungMidi[frame])) {
      periodSeconds[frame] = UNVOICED_PERIOD_SECONDS
      ratio[frame] = 1
      continue
    }

    periodSeconds[frame] = 1 / track.hz[frame]
    const heardMidi =
      (isAutotuneOn ? targetMidi[frame] : sungMidi[frame]) + transpose
    ratio[frame] = 2 ** ((heardMidi - sungMidi[frame]) / 12)
  }

  return { periodSeconds, ratio }
}

/* What the cartoon shifter does to the part kept, from `startMs` into the
 * take: a cartoon key change moves all of it; Voice only the frames
 * planRetune retunes, since only there does the retune take the pitch back
 * down. Elsewhere (breaths, a note too quiet or rough to follow, a take
 * with no pitch found) Voice leaves the sound as it was instead of moving
 * its note. */
export function planCartoonShift(
  track: PitchTrack,
  {
    keySemitones,
    voiceColour,
    startMs,
    durationMs,
  }: {
    keySemitones: number
    voiceColour: number
    startMs: number
    durationMs: number
  },
): SemitoneCurve {
  const { sungMidi } = findRetuneTargets(track)
  const lastFrame = track.frameCount - 1
  const semitones = new Float32Array(Math.ceil(durationMs / track.hopMs) + 1)

  for (let i = 0; i < semitones.length; i++) {
    /* Clamped like applyRetune's frameAt, so both passes agree at the ends */
    const frame = Math.min(
      lastFrame,
      Math.max(0, frameIndexAt(track, startMs + i * track.hopMs)),
    )
    const isSung = track.frameCount > 0 && !Number.isNaN(sungMidi[frame])
    semitones[i] = keySemitones + (isSung ? voiceColour : 0)
  }

  return { hopMs: track.hopMs, semitones }
}

function createHannWindow(length: number): Float32Array {
  return Float32Array.from(
    { length },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / length),
  )
}

/*
 * 0 where grains overlap, up to 1 where they only meet end to end. Evening out
 * the loudness there would undo the very fades that keep the grains apart, and
 * give back the take as it was sung.
 */
function grainGap(ratio: number): number {
  const gap = (GAP_START_RATIO - ratio) / (GAP_START_RATIO - GAP_FULL_RATIO)

  return Math.min(1, Math.max(0, gap))
}

/* The middle of the loudest eighth of a period around a sample: the pulse of
 * the voice, which every period has one of */
function findPulse(
  samples: Float32Array,
  around: number,
  period: number,
): number {
  const reach = Math.round(period / 2)
  const halfWidth = Math.max(1, Math.round(period / 16))
  const energyAt = (sample: number) => (samples[sample] ?? 0) ** 2
  let energy = 0
  for (let i = -halfWidth; i <= halfWidth; i++) {
    energy += energyAt(around - reach + i)
  }

  let loudest = energy
  let pulse = around - reach
  for (let sample = around - reach + 1; sample < around + reach; sample++) {
    energy += energyAt(sample + halfWidth) - energyAt(sample - halfWidth - 1)
    if (energy > loudest) {
      loudest = energy
      pulse = sample
    }
  }

  return pulse
}

/*
 * Pitch-synchronous overlap-add (TD-PSOLA). The take is cut into grains two
 * voice periods long, one per period. Laying them down closer together than
 * they were cut raises the pitch, further apart lowers it, and each grain
 * still comes from its own moment, so the timing stays. Because a grain keeps
 * its own shape, the voice keeps its own colour: only the pitch moves.
 */
export function applyRetune(
  { samples, sampleRate }: TakeSource,
  track: PitchTrack,
  { periodSeconds, ratio }: Retune,
): Float32Array {
  const lastFrame = track.frameCount - 1
  const frameAt = (sample: number) =>
    Math.min(
      lastFrame,
      Math.max(0, frameIndexAt(track, (sample / sampleRate) * 1000)),
    )
  const periodAt = (sample: number) =>
    track.frameCount === 0
      ? UNVOICED_PERIOD_SECONDS * sampleRate
      : periodSeconds[frameAt(sample)] * sampleRate
  const ratioAt = (sample: number) =>
    track.frameCount === 0 ? 1 : ratio[frameAt(sample)]

  /* Where grains are cut: one voice period apart */
  const cutMarks: number[] = []
  for (let mark = 0; mark < samples.length; mark += periodAt(mark)) {
    cutMarks.push(Math.round(mark))
  }

  const output = new Float32Array(samples.length)
  const weight = new Float32Array(samples.length)
  let nearestCut = 0
  /* A held note asks for the same grain length again and again: build each
   * window once, not once per grain. */
  const windows = new Map<number, Float32Array>()
  const windowOfLength = (length: number) => {
    let window = windows.get(length)
    if (!window) {
      window = createHannWindow(length)
      windows.set(length, window)
    }

    return window
  }

  /* Where grains are laid down: a period apart, divided by the ratio */
  for (
    let mark = 0;
    mark < samples.length;
    mark += periodAt(mark) / ratioAt(mark)
  ) {
    while (
      nearestCut + 1 < cutMarks.length &&
      Math.abs(cutMarks[nearestCut + 1] - mark) <=
        Math.abs(cutMarks[nearestCut] - mark)
    ) {
      nearestCut++
    }

    const mid = cutMarks[nearestCut]
    const halfLength = Math.max(1, Math.round(periodAt(mid)))
    /* With no other grain on top, one cut between two pulses would keep both,
     * and with them the note as sung. In the middle, only one is left. */
    const cut =
      grainGap(ratioAt(mark)) > 0 ? findPulse(samples, mid, periodAt(mid)) : mid
    const window = windowOfLength(2 * halfLength)
    const place = Math.round(mark)

    for (let i = 0; i < window.length; i++) {
      const from = cut - halfLength + i
      const to = place - halfLength + i
      if (from < 0 || from >= samples.length) continue
      if (to < 0 || to >= samples.length) continue

      output[to] += samples[from] * window[i]
      weight[to] += window[i]
    }
  }

  /* Divided by how much window covers each sample, so grains laid closer
   * together don't come out louder */
  for (let i = 0; i < output.length; i++) {
    const covered = Math.max(
      weight[i],
      weight[i] < 1 ? grainGap(ratioAt(i)) : 0,
    )
    output[i] = covered > 0 ? output[i] / covered : samples[i]
  }

  return output
}

/* The pitch of the whole take, found once and kept: retuning with other
 * options reuses it. Runs in one go: it's meant for the pitch worker, where
 * nothing waits on it. */
export function findPitchTrack(trackSource: TakeSource): PitchTrack {
  const track = createPitchTrack(trackSource)
  createFrameTracker(trackSource, track)(0, track.frameCount)

  return track
}

/*
 * Autotunes and/or transposes the take. `track` is found on the same take at
 * the analysis rate; `source` is the take at full quality, which is what gets
 * retuned.
 */
export function retune(
  source: TakeSource,
  track: PitchTrack,
  options: RetuneOptions,
): Float32Array {
  return applyRetune(source, track, planRetune(track, options))
}
