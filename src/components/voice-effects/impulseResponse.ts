/* The sound reaches the far walls after this long, so the first echoes don't
 * smear the words: 20 ms of silence before the tail starts. */
const PRE_DELAY_SECONDS = 0.02
/* -60 dB, where a room's echo counts as gone (the "RT60" of acoustics) */
const DECAY_END_AMPLITUDE = 0.001

/* Small seeded random numbers (mulberry32), so the same hall sounds the same
 * every time it is rendered. */
export function createRandom(seed: number) {
  let state = seed

  return function random() {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/*
 * A made-up hall: white noise that fades out exponentially, reaching -60 dB
 * after `seconds`. Convolving a voice with it sounds like singing in a big
 * room, and needs no recorded impulse file to download.
 */
export function createImpulseResponse(
  sampleRate: number,
  seconds: number,
): Float32Array<ArrayBuffer> {
  const preDelay = Math.round(PRE_DELAY_SECONDS * sampleRate)
  const tailLength = Math.round(seconds * sampleRate)
  const impulse = new Float32Array(preDelay + tailLength)
  const random = createRandom(1)
  /* Per sample, so the envelope reaches DECAY_END_AMPLITUDE at the end */
  const decayPerSample = Math.log(DECAY_END_AMPLITUDE) / tailLength

  for (let i = 0; i < tailLength; i++) {
    impulse[preDelay + i] = (random() * 2 - 1) * Math.exp(decayPerSample * i)
  }

  return impulse
}
