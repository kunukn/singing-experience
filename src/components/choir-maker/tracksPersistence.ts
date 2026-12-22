import { get, set } from 'idb-keyval'

import {
  createTakeStorage,
  spotKey,
} from '@/components/song-analyser/takeStorage'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

import { isAllowedBpm } from './beat'
import { isAllowedTranspose } from './trackKey'
import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
  type TrackSettings,
  type TrackSplit,
  MAX_TRACKS,
} from './tracks'

/*
 * Keeps Choir Maker's tracks across reloads: the raw take, and beside it where
 * it sits, its trim, its splits, its volume, its key, and whether autotune and the track
 * itself are on.
 */

/* Saved apart from the take: every move would otherwise rewrite the audio. */
const SETTINGS_NAME = 'settings'

const storage = createTakeStorage(
  'syng-choir-maker',
  [SETTINGS_NAME],
  MAX_TRACKS,
)

/* Tagged with the take they were made for, so settings left behind by an
 * earlier take are never used for a new one. */
type SavedSettings = Omit<
  TrackSettings,
  'splits' | 'transpose' | 'isAutotuneOn'
> &
  Pick<Track, 'bpm'> & {
    recordedAtMs: number
    /* Missing on tracks saved before they could be split */
    splits?: readonly TrackSplit[]
    /* Missing on tracks saved before their key could change */
    transpose?: number
    /* Missing on tracks saved before they could be autotuned */
    isAutotuneOn?: boolean
  }

function isTrim(value: unknown): value is TrackSettings['trim'] {
  if (value === null) return true
  if (typeof value !== 'object') return false

  const { startMs, endMs } = value as { startMs?: number; endMs?: number }

  return (
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    startMs! >= 0 &&
    endMs! > startMs!
  )
}

/* In order and inside the trim, or they don't belong to this sound */
function areSplits(
  value: unknown,
  trim: TrackSettings['trim'],
): value is readonly TrackSplit[] {
  if (!Array.isArray(value)) return false

  let previousMs = trim?.startMs ?? 0

  return value.every((split: Partial<TrackSplit> | null) => {
    const { takeMs, shiftMs } = split ?? {}
    const isPlaced =
      Number.isFinite(takeMs) &&
      Number.isFinite(shiftMs) &&
      takeMs! > previousMs &&
      takeMs! < (trim?.endMs ?? Infinity)
    previousMs = takeMs!

    return isPlaced
  })
}

function isSavedSettings(value: unknown): value is SavedSettings {
  if (typeof value !== 'object' || value === null) return false

  const saved = value as Partial<SavedSettings>

  return (
    Number.isFinite(saved.recordedAtMs) &&
    Number.isFinite(saved.offsetMs) &&
    Number.isFinite(saved.volume) &&
    saved.volume! >= 0 &&
    saved.volume! <= 1 &&
    typeof saved.isOn === 'boolean' &&
    isTrim(saved.trim) &&
    (saved.splits === undefined || areSplits(saved.splits, saved.trim)) &&
    (saved.transpose === undefined || isAllowedTranspose(saved.transpose)) &&
    (saved.isAutotuneOn === undefined ||
      typeof saved.isAutotuneOn === 'boolean')
  )
}

export const saveTrackTake = storage.saveTake
export const deleteSavedTrack = storage.deleteTake
export const deleteAllSavedTracks = storage.deleteAllTakes

/* Settings that aren't saved only mean the track opens as recorded. */
export function saveTrackSettings(slot: number, track: Track): Promise<void> {
  const saved: SavedSettings = {
    offsetMs: track.offsetMs,
    trim: track.trim,
    splits: track.splits,
    volume: track.volume,
    isOn: track.isOn,
    transpose: track.transpose,
    isAutotuneOn: track.isAutotuneOn,
    bpm: track.bpm,
    recordedAtMs: track.take.recordedAt.getTime(),
  }

  return storage.attempt(
    () => set(spotKey(SETTINGS_NAME, slot), saved, storage.store),
    undefined,
  )
}

/* Settings that can't be read only cost the settings: the take still opens. */
async function readSettings(
  slot: number,
  take: Take,
): Promise<Omit<Track, 'take'>> {
  try {
    const saved: unknown = await get(
      spotKey(SETTINGS_NAME, slot),
      storage.store,
    )
    if (
      !isSavedSettings(saved) ||
      saved.recordedAtMs !== take.recordedAt.getTime()
    ) {
      return { ...DEFAULT_TRACK_SETTINGS }
    }

    const { offsetMs, trim, volume, isOn, bpm } = saved
    const { splits = [], transpose = 0, isAutotuneOn = false } = saved
    const settings = {
      offsetMs,
      trim,
      splits,
      volume,
      isOn,
      transpose,
      isAutotuneOn,
    }

    return bpm !== undefined && isAllowedBpm(bpm)
      ? { ...settings, bpm }
      : settings
  } catch {
    return { ...DEFAULT_TRACK_SETTINGS }
  }
}

export function loadTrack(slot: number): Promise<Track | null> {
  return storage.attempt(async () => {
    const take = await storage.readTake(slot)

    return take && { take, ...(await readSettings(slot, take)) }
  }, null)
}
