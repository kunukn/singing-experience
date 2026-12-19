/* Below this a take is too quiet to enjoy or to read notes from. Shared by the
 * live hint and the warning after the take, so the two never disagree. */
export const TOO_QUIET_DB = -45
/* A sample this close to full scale has probably been cut off by the mic. */
export const CLIPPING_LEVEL = 0.99

/* The bar's scale: a quiet room sits at the empty end, a belt near the top */
const SCALE_MIN_DB = -60
const SCALE_MAX_DB = -6

/* The bar's good zone, as shares of its length. The last tenth is kept for
 * sound the mic cut off: the average level alone can't tell that. */
export const GOOD_ZONE_END = 0.9
export const GOOD_ZONE_START = scaleLevel(TOO_QUIET_DB)

/* Share of the bar a second. The bar rises at once but falls slowly, so it
 * reads as a level and not as a flicker. */
const FALL_PER_SECOND = 0.7
/* One loud moment is over in a frame: long enough to read the hint */
const TOO_LOUD_HOLD_MS = 1500
/* The quiet start or end of a note is no reason to ask for more */
const TOO_QUIET_AFTER_MS = 1000
/* A pause this long means the singer has stopped, so the hint goes */
const SINGING_PAUSE_MS = 1500
/* A hidden tab draws no frames: its gap must not count as quiet singing */
const MAX_FRAME_MS = 100

/* How loud the mic signal is, both 0–1: the average decides how loud it
 * sounds, the peak whether the mic cut it off. */
export type SoundLevel = { rms: number; peak: number }

export type VolumeAdvice = 'tooQuiet' | 'tooLoud'

function toDecibels(rms: number): number {
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity
}

function scaleLevel(levelDb: number): number {
  const share = (levelDb - SCALE_MIN_DB) / (SCALE_MAX_DB - SCALE_MIN_DB)

  return Math.min(1, Math.max(0, share)) * GOOD_ZONE_END
}

/*
 * Turns the mic's level into a bar and a hint. Only singing counts as too
 * quiet: silence and breaths never ask for more.
 *
 * Kept free of Vue and timers, so the timing can be tested with hand-written
 * timestamps.
 */
export function createVolumeMeter() {
  let ratio = 0
  let quietMs = 0
  let previousMs: number | null = null
  let lastClippedMs = -Infinity
  let lastSungMs = -Infinity

  function update(
    { rms, peak, isSinging }: SoundLevel & { isSinging: boolean },
    nowMs: number,
  ): { ratio: number; advice: VolumeAdvice | null } {
    const frameMs = Math.min(MAX_FRAME_MS, nowMs - (previousMs ?? nowMs))
    previousMs = nowMs

    const levelDb = toDecibels(rms)
    const isClipped = peak >= CLIPPING_LEVEL
    if (isClipped) lastClippedMs = nowMs
    if (isSinging) lastSungMs = nowMs

    const target = isClipped ? 1 : scaleLevel(levelDb)
    ratio = Math.max(target, ratio - (FALL_PER_SECOND * frameMs) / 1000)

    if (levelDb >= TOO_QUIET_DB || nowMs - lastSungMs >= SINGING_PAUSE_MS) {
      quietMs = 0
    } else if (isSinging) {
      quietMs += frameMs
    }

    if (nowMs - lastClippedMs < TOO_LOUD_HOLD_MS) {
      return { ratio, advice: 'tooLoud' }
    }

    return { ratio, advice: quietMs >= TOO_QUIET_AFTER_MS ? 'tooQuiet' : null }
  }

  return { update }
}
