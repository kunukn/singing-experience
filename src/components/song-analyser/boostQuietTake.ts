import { percentile } from './takeStats'
import { DIGITAL_SILENCE_DB, measureFrameLevelsDb } from './trimSilence'

/* Where a quiet take's loud end is raised to: a comfortable speaking level,
 * with room above it for peaks. Louder takes are left as they are. */
const TARGET_LEVEL_DB = -25
/* Near the ends, so a short pause or a little singing is enough to count, but
 * a tap on the screen isn't. */
const LOUD_PERCENTILE = 0.98
const QUIET_PERCENTILE = 0.02
/* A room with nobody singing stays within a few dB. Raising it would only play
 * hiss, and hide that the take was too quiet. */
const MIN_VOICE_ABOVE_ROOM_DB = 15
/* About -1 dB: a raised peak never clips. */
const PEAK_CEILING = 0.89

/*
 * Raises a take from a quiet mic to a normal level. An iPad's raw mic records a
 * voice at about -50 dB: barely audible when played, and under the fixed floor
 * that analysis and autotune treat as silence.
 *
 * One gain for the whole take, unlike a mic's auto gain, so loud and soft
 * singing keep their difference. Levels come from the whole recording, because
 * the part kept after trimming may have no pause left to compare with.
 */
export function boostQuietTake(
  kept: Float32Array,
  recorded: Float32Array,
  sampleRate: number,
): Float32Array {
  /* A mic can deliver pure zeros while it starts, which isn't the room */
  const levelsDb = measureFrameLevelsDb(recorded, sampleRate).filter(
    (db) => db > DIGITAL_SILENCE_DB,
  )
  if (levelsDb.length === 0) return kept

  const loudDb = percentile(levelsDb, LOUD_PERCENTILE)
  const roomDb = percentile(levelsDb, QUIET_PERCENTILE)
  if (loudDb >= TARGET_LEVEL_DB) return kept
  if (loudDb - roomDb < MIN_VOICE_ABOVE_ROOM_DB) return kept

  let peak = 0
  for (const sample of kept) peak = Math.max(peak, Math.abs(sample))
  if (peak === 0) return kept

  const gain = Math.min(
    10 ** ((TARGET_LEVEL_DB - loudDb) / 20),
    PEAK_CEILING / peak,
  )

  return gain > 1 ? kept.map((sample) => sample * gain) : kept
}
