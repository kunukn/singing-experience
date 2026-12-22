import { BEATS_PER_BAR } from './beat'

/* The ticks of the count-in, the beat through a take and the beat heard before
 * one: all the same sounds, so the singer records to what they heard. */

type TickSound = { hz: number; seconds: number; gain: number }

/* Clear over a voice's quiet start, not startling in headphones */
const PLAIN_TICK: TickSound = { hz: 1000, seconds: 0.05, gain: 0.25 }
/* As the tone engine's playTickAt, which has an AudioContext of its own: a
 * short C8, far above the singing. 0.125 is -18 dB; beat 1 is twice that. */
const BEAT_TICK: TickSound = { hz: 4186, seconds: 0.015, gain: 0.125 }
const FIRST_BEAT_TICK: TickSound = { ...BEAT_TICK, gain: 0.25 }
/* Keeps the tick's edge from spilling a click into the voice's range */
const TICK_ATTACK_SECONDS = 0.002

/* Far past any real device: a wrong report must not eat into the singing */
export const MAX_LATENCY_SECONDS = 0.5

/* How long after its time on the context's clock a sound is heard */
export function readOutputLatencySeconds(context: AudioContext) {
  return Math.min(
    MAX_LATENCY_SECONDS,
    (context.baseLatency || 0) + (context.outputLatency || 0),
  )
}

function playTick(
  context: AudioContext,
  output: AudioNode,
  startAt: number,
  { hz, seconds, gain }: TickSound,
) {
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.frequency.value = hz
  envelope.gain.setValueAtTime(0, startAt)
  envelope.gain.linearRampToValueAtTime(gain, startAt + TICK_ATTACK_SECONDS)
  /* 0.001 is -60 dB; an exponential ramp can't reach 0 */
  envelope.gain.exponentialRampToValueAtTime(0.001, startAt + seconds)
  oscillator.connect(envelope).connect(output)
  oscillator.start(startAt)
  oscillator.stop(startAt + seconds)
}

/* For a countdown without a tempo */
export function playPlainTick(
  context: AudioContext,
  output: AudioNode,
  startAt: number,
) {
  playTick(context, output, startAt, PLAIN_TICK)
}

/* `tick` counts beats from a beat 1 at 0, and is below 0 in a count-in */
export function playBeatTick(
  context: AudioContext,
  output: AudioNode,
  startAt: number,
  tick: number,
) {
  const isFirstBeat = tick % BEATS_PER_BAR === 0
  playTick(context, output, startAt, isFirstBeat ? FIRST_BEAT_TICK : BEAT_TICK)
}
