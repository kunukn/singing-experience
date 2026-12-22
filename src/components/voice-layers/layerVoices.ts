import { keptSpan } from './layerTiming'
import {
  EDGE_FADE_SECONDS,
  mixGain,
  type MixTrack,
  trackGain,
} from './mixLayers'

/* Glides to within 5% of a new level in 15 ms: no click, and feels instant */
const LEVEL_TIME_CONSTANT = 0.005
/* Long enough for a voice to fade to nothing before it stops */
const STOP_SECONDS = 0.035

type Voice = {
  track: MixTrack
  node: AudioBufferSourceNode
  level: GainNode
}

export type LayerVoices = {
  /* Plays the tracks so that the timeline's 0:00 falls on `zeroTime`, a time
   * on the context's clock. One in the past starts them partway. */
  start: (tracks: readonly (MixTrack | null)[], zeroTime: number) => void
  /* Follows a change while they play: on or off, volume, a move or a trim */
  update: (tracks: readonly (MixTrack | null)[]) => void
  /* Fades out */
  stop: () => void
}

function isSameSound(a: MixTrack, b: MixTrack) {
  return (
    a.buffer === b.buffer &&
    a.offsetMs === b.offsetMs &&
    a.trim?.startMs === b.trim?.startMs &&
    a.trim?.endMs === b.trim?.endMs
  )
}

/*
 * The tracks playing together on one AudioContext, one voice for each slot.
 * Switched-off tracks play too, at no volume, so switching one on brings it in
 * at the right moment.
 */
export function createLayerVoices(
  context: AudioContext,
  output: AudioNode,
): LayerVoices {
  const master = context.createGain()
  master.connect(output)
  const voices = new Map<number, Voice>()
  let zeroTime = 0

  function glide(parameter: AudioParam, value: number) {
    parameter.setTargetAtTime(value, context.currentTime, LEVEL_TIME_CONSTANT)
  }

  function startVoice(slot: number, track: MixTrack) {
    const { startMs, endMs } = keptSpan(track, track.buffer.duration * 1000)
    const startAt = Math.max(context.currentTime, zeroTime + startMs / 1000)
    const duration = zeroTime + endMs / 1000 - startAt
    if (duration <= 0) return

    const node = context.createBufferSource()
    node.buffer = track.buffer
    /* The fades at the two ends, apart from the level the singer sets */
    const edges = context.createGain()
    const fade = Math.min(EDGE_FADE_SECONDS, duration / 2)
    edges.gain.setValueAtTime(0, startAt)
    edges.gain.linearRampToValueAtTime(1, startAt + fade)
    edges.gain.setValueAtTime(1, startAt + duration - fade)
    edges.gain.linearRampToValueAtTime(0, startAt + duration)
    const level = context.createGain()
    level.gain.value = trackGain(track)

    node.connect(edges).connect(level).connect(master)
    node.addEventListener('ended', () => level.disconnect())
    /* Rounding can put a sound's very start just below 0, which start() refuses */
    const offset = Math.max(0, startAt - zeroTime - track.offsetMs / 1000)
    node.start(startAt, offset, duration)
    voices.set(slot, { track, node, level })
  }

  function stopVoice(slot: number) {
    const voice = voices.get(slot)
    if (!voice) return

    voices.delete(slot)
    glide(voice.level.gain, 0)
    voice.node.stop(context.currentTime + STOP_SECONDS)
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
