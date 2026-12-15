import { percentile } from './takeStats'

/* Quietest level treated as sound, whatever the room's noise floor... */
const ABSOLUTE_FLOOR_DB = -50
/*
 * ...unless the mic itself is quiet: a voice counts as sound down to this far
 * below the take's peak. An iPad's raw mic can put a voice at -50 dB, right at
 * the fixed floor, which cut counting to ten down to "2, 3".
 */
const QUIET_MIC_RANGE_DB = 20
/* Near the top, so a little singing in a long take still sets the peak, but
 * not the very top, which may be a tap on the screen. */
const PEAK_PERCENTILE = 0.98
/* Sound starts this far above the quietest 10% of frames... */
const NOISE_MARGIN_DB = 10
/* ...unless that would cut into the singing: a take with no silence has its
 * "noise floor" at the quiet end of the voice, and a whisper can sit about 30 dB
 * below a belt. */
const SINGING_RANGE_DB = 35

/* The level, from a take's frame levels, above which a frame counts as sound
 * rather than the room. Shared by analysis, autotune and silence trimming. It
 * only decides what counts: it never changes how loud the take is. */
export function findSoundGateDb(rmsDb: ArrayLike<number>): number {
  const quietEnd = percentile(rmsDb, 0.1)
  const loudEnd = percentile(rmsDb, 0.9)
  const floorDb = Math.min(
    ABSOLUTE_FLOOR_DB,
    percentile(rmsDb, PEAK_PERCENTILE) - QUIET_MIC_RANGE_DB,
  )

  return Math.max(
    floorDb,
    Math.min(quietEnd + NOISE_MARGIN_DB, loudEnd - SINGING_RANGE_DB),
  )
}
