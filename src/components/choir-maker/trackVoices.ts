import { soundingParts, type TrackPart } from './trackTiming'
import { EDGE_FADE_SECONDS, mixGain, type MixTrack, trackGain } from './mixDown'

/* Glides to within 5% of a new level in 15 ms: no click, and feels instant */
const LEVEL_TIME_CONSTANT = 0.005

export function glideTo(
  context: BaseAudioContext,
  parameter: AudioParam,
  value: number,
) {
  parameter.setTargetAtTime(value, context.currentTime, LEVEL_TIME_CONSTANT)
}

/* Long enough for a voice to fade to nothing before it stops */
const STOP_SECONDS = 0.035

type Voice = {
  track: MixTrack
  /* One for each part of a split track */
  nodes: readonly AudioBufferSourceNode[]
  level: GainNode
}

export type TrackVoices = {
  /* Plays the tracks so that the timeline's 0:00 falls on `zeroTime`, a time
   * on the context's clock. One in the past starts them partway. */
  start: (tracks: readonly (MixTrack | null)[], zeroTime: number) => void
  /* Follows a change while they play: on or off, volume, a move, a trim or a split */
  update: (tracks: readonly (MixTrack | null)[]) => void
  /* Fades out */
  stop: () => void
}

const partsOf = (track: MixTrack) =>
  soundingParts(track, track.buffer.duration * 1000)

function isSameSound(a: MixTrack, b: MixTrack) {
  const partsOfA = partsOf(a)
  const partsOfB = partsOf(b)

  return (
    a.buffer === b.buffer &&
    partsOfA.length === partsOfB.length &&
    partsOfA.every(
      ({ startMs, endMs, offsetMs }, index) =>
        startMs === partsOfB[index].startMs &&
        endMs === partsOfB[index].endMs &&
        offsetMs === partsOfB[index].offsetMs,
    )
  )
}

/*
 * The tracks playing together on one AudioContext, one voice for each slot.
 * Switched-off tracks play too, at no volume, so switching one on brings it in
 * at the right moment.
 */
export function createTrackVoices(
  context: AudioContext,
  output: AudioNode,
): TrackVoices {
  const master = context.createGain()
  master.connect(output)
  const voices = new Map<number, Voice>()
  let zeroTime = 0

  const glide = (parameter: AudioParam, value: number) =>
    glideTo(context, parameter, value)

  /* null when the part is already over */
  function startPart(
    buffer: AudioBuffer,
    { startMs, endMs, offsetMs }: TrackPart,
    level: GainNode,
  ) {
    const partZeroTime = zeroTime + offsetMs / 1000
    const startAt = Math.max(context.currentTime, partZeroTime + startMs / 1000)
    const duration = partZeroTime + endMs / 1000 - startAt
    if (duration <= 0) return null

    const node = context.createBufferSource()
    node.buffer = buffer
    /* The fades at the two ends, apart from the level the singer sets */
    const edges = context.createGain()
    const fade = Math.min(EDGE_FADE_SECONDS, duration / 2)
    edges.gain.setValueAtTime(0, startAt)
    edges.gain.linearRampToValueAtTime(1, startAt + fade)
    edges.gain.setValueAtTime(1, startAt + duration - fade)
    edges.gain.linearRampToValueAtTime(0, startAt + duration)
    node.connect(edges).connect(level)
    /* Rounding can put a sound's very start just below 0, which start() refuses */
    node.start(startAt, Math.max(0, startAt - partZeroTime), duration)

    return node
  }

  function startVoice(slot: number, track: MixTrack) {
    const level = context.createGain()
    level.gain.value = trackGain(track)
    const nodes = partsOf(track)
      .map((part) => startPart(track.buffer, part, level))
      .filter((node) => node !== null)
    if (nodes.length === 0) return

    level.connect(master)
    nodes.at(-1)!.addEventListener('ended', () => level.disconnect())
    voices.set(slot, { track, nodes, level })
  }

  function stopVoice(slot: number) {
    const voice = voices.get(slot)
    if (!voice) return

    voices.delete(slot)
    glide(voice.level.gain, 0)
    for (const node of voice.nodes) {
      node.stop(context.currentTime + STOP_SECONDS)
    }
  }

  function stop() {
    for (const slot of voices.keys()) stopVoice(slot)
  }

  const present = (tracks: readonly (MixTrack | null)[]) =>
    tracks.filter((track) => track !== null)

  return {
    start(tracks, newZeroTime) {
      stop()
      zeroTime = newZeroTime
      master.gain.value = mixGain(present(tracks))
      for (const [slot, track] of tracks.entries()) {
        if (track) startVoice(slot, track)
      }
    },
    update(tracks) {
      glide(master.gain, mixGain(present(tracks)))
      for (const [slot, track] of tracks.entries()) {
        const voice = voices.get(slot)
        if (track && voice && isSameSound(voice.track, track)) {
          voice.track = track
          glide(voice.level.gain, trackGain(track))
        } else {
          stopVoice(slot)
          if (track) startVoice(slot, track)
        }
      }
    },
    stop,
  }
}
