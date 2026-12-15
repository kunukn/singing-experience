import type { TakeSource } from '@/components/song-analyser/pitchTrack'

import { createRandom } from './impulseResponse'
import { byAmount } from './voiceEffects'

/* One turn of a 45 rpm single, about 1.33 s: slow enough to sound lazy, short
 * enough that a stuck needle repeats a word or two, not a whole line. All that
 * comes back with the rotation shares it: scratches, the hiss's swell, the
 * wow and the skips. */
export const RECORD_TURN_SECONDS = 60 / 45

/* Turns before the dust repeats, about 13 s: too long to notice the loop */
const SURFACE_TURNS = 10
/* Scratches across the grooves: where in the turn the needle meets each, and
 * how hard. Unevenly spread, so the turn has a limp you can follow. */
const SCRATCHES = [
  { angle: 0.08, strength: 1 },
  { angle: 0.19, strength: 0.45 },
  { angle: 0.6, strength: 0.3 },
]
/* How far the hiss swells and fades over a turn, as a part of its level */
const HISS_SWELL = 0.6
const POP_MIN_SECONDS = 0.001
const POP_MAX_SECONDS = 0.003

/* From level 6 the needle gets stuck; below it every word is kept */
const SKIP_MIN_AMOUNT = 60
const SKIP_MAX_AMOUNT = 100
const SKIP_INTERVAL_SECONDS = { atMin: 12, atMax: 5 }
/* A shorter take has no room for a turn, its repeat and some song after */
const SKIP_MIN_TURNS = 3
/* Places tried for each skip; the loudest wins, so it isn't lost in a pause */
const SKIP_CANDIDATES = 4
/* Blends the jump, so only the needle's own click is heard */
const SKIP_FADE_SECONDS = 0.005
const NEEDLE_CLICK_STRENGTH = 0.15

/* Adds a short burst of noise that dies out, as dust under a needle does.
 * Past the end it goes on from the start, so a loop has no cut pop. */
function addPop(
  samples: Float32Array,
  startIndex: number,
  strength: number,
  { sampleRate, random }: { sampleRate: number; random: () => number },
) {
  const seconds =
    POP_MIN_SECONDS + random() * (POP_MAX_SECONDS - POP_MIN_SECONDS)
  const length = Math.round(seconds * sampleRate)
  for (let i = 0; i < length; i++) {
    /* e^-5 is about -43 dB: gone by the end of the burst */
    const decay = Math.exp((-5 * i) / length)
    samples[(startIndex + i) % samples.length] +=
      (random() * 2 - 1) * strength * decay
  }
}

/*
 * What the needle picks up besides the voice, to play on a loop: hiss that
 * swells once per turn, scratches that tick at the same places every turn,
 * and dust popping at random. The ticks coming back are what makes it sound
 * like something turning; dust alone sounds like rain. Seeded, so the same
 * settings always give the same file.
 */
export function createRecordSurface(
  sampleRate: number,
  amount: number,
): Float32Array<ArrayBuffer> {
  const turnLength = Math.round(RECORD_TURN_SECONDS * sampleRate)
  const surface = new Float32Array(turnLength * SURFACE_TURNS)
  const random = createRandom(2)
  const popOptions = { sampleRate, random }

  const hissLevel = byAmount(amount, 0.003, 0.012)
  for (let i = 0; i < surface.length; i++) {
    const swell = 1 + HISS_SWELL * Math.sin((2 * Math.PI * i) / turnLength)
    surface[i] = (random() * 2 - 1) * hissLevel * swell
  }

  /* Pops stay well under a voice's peaks: a louder one would make limitPeak
   * turn the whole take down */
  const scratchLevel = byAmount(amount, 0.08, 0.25)
  const dustLevel = byAmount(amount, 0.08, 0.3)
  /* Per second, not per turn, so a slower record crackles as much */
  const dustPerSecond = byAmount(amount, 4, 20)
  const dustCount = dustPerSecond * RECORD_TURN_SECONDS * SURFACE_TURNS
  for (let turn = 0; turn < SURFACE_TURNS; turn++) {
    for (const { angle, strength } of SCRATCHES) {
      /* The needle never hits a scratch quite the same way twice */
      const hit = 0.7 + 0.3 * random()
      addPop(
        surface,
        Math.round((turn + angle) * turnLength),
        scratchLevel * strength * hit,
        popOptions,
      )
    }
  }
  for (let pop = 0; pop < dustCount; pop++) {
    /* Cubed: most dust is faint, with a loud pop now and then */
    const strength = dustLevel * random() ** 3
    addPop(surface, Math.floor(random() * surface.length), strength, popOptions)
  }

  return surface
}

function energyBetween(samples: Float32Array, start: number, end: number) {
  let energy = 0
  for (let i = start; i < end; i++) energy += samples[i] ** 2

  return energy
}

/*
 * A needle that gets stuck: now and then the last turn plays again over the
 * next one, then the song goes on where it would have been. The take keeps
 * its length, so the notes map still lines up with the player.
 *
 * Never changes the source, which is cached and shared. A light amount or a
 * very short take comes back as it was.
 */
export function skipGroove(source: TakeSource, amount: number): TakeSource {
  const { samples, sampleRate } = source
  const turnLength = Math.round(RECORD_TURN_SECONDS * sampleRate)
  if (amount < SKIP_MIN_AMOUNT) return source
  if (samples.length < SKIP_MIN_TURNS * turnLength) return source

  const strength =
    (amount - SKIP_MIN_AMOUNT) / (SKIP_MAX_AMOUNT - SKIP_MIN_AMOUNT)
  const intervalSeconds =
    SKIP_INTERVAL_SECONDS.atMin +
    (SKIP_INTERVAL_SECONDS.atMax - SKIP_INTERVAL_SECONDS.atMin) * strength
  const skipCount = Math.max(
    1,
    Math.floor(samples.length / (intervalSeconds * sampleRate)),
  )
  /* One skip in each stretch, with the turn it repeats inside it too, so
   * skips never overlap */
  const stretchLength = Math.floor(samples.length / skipCount)
  const fadeLength = Math.round(SKIP_FADE_SECONDS * sampleRate)
  const room = stretchLength - 2 * turnLength - fadeLength
  /* Seeded by the length, so takes don't all skip at the same moments */
  const random = createRandom(samples.length)
  const skipped = samples.slice()

  for (let skip = 0; skip < skipCount; skip++) {
    let skipStart = 0
    let loudest = -1
    for (let candidate = 0; candidate < SKIP_CANDIDATES; candidate++) {
      const start =
        skip * stretchLength + turnLength + Math.floor(random() * room)
      const energy = energyBetween(samples, start - turnLength, start)
      if (energy > loudest) {
        loudest = energy
        skipStart = start
      }
    }

    for (let i = 0; i < turnLength + fadeLength; i++) {
      /* 0 to 1 at the jump back, 1 to 0 just after the jump ahead */
      const repeatGain = Math.min(
        1,
        i / fadeLength,
        (turnLength + fadeLength - i) / fadeLength,
      )
      skipped[skipStart + i] =
        samples[skipStart + i] * (1 - repeatGain) +
        samples[skipStart + i - turnLength] * repeatGain
    }
    for (const jump of [skipStart, skipStart + turnLength]) {
      addPop(skipped, jump, NEEDLE_CLICK_STRENGTH, { sampleRate, random })
    }
  }

  return { samples: skipped, sampleRate }
}
