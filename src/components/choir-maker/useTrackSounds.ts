import { decodeTake } from '@/components/song-analyser/decodeTake'
import type { PitchTrack } from '@/components/song-analyser/pitchTrack'
import {
  findPitchTrackOffPage,
  retuneOffPage,
} from '@/components/voice-effects/pitchWorkerClient'
import { waveformPeaks } from '@/components/voice-effects/waveformPeaks'

import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
  type TrackSettings,
} from './tracks'
import { MIX_SAMPLE_RATE, type MixTrack } from './mixDown'

/* One peak for this much sound: fine enough to line two tracks up by eye */
const PEAK_MS = 40

export type TrackSound = {
  buffer: AudioBuffer
  durationMs: number
  peaks: readonly number[]
}

/* What went wrong: the take can't be read, or it can't be autotuned or moved
 * to its new key */
export type TrackFailure = 'take' | 'autotune' | 'key'

/* Slow work done once for each take, however many tracks share it */
type TakeWork = {
  asSung?: Promise<TrackSound>
  pitchTrack?: Promise<PitchTrack>
}

/* What is done to the pitch of a take */
type Tuning = Pick<TrackSettings, 'transpose' | 'isAutotuneOn'>

const tuningKey = ({ transpose, isAutotuneOn }: Tuning) =>
  `${isAutotuneOn}|${transpose}`

/* A take's sound by its tuningKey. null: it can't be made. */
type SoundsByTuning = ReadonlyMap<string, TrackSound | null>

const AS_SUNG = tuningKey(DEFAULT_TRACK_SETTINGS)

function toTrackSound(buffer: AudioBuffer): TrackSound {
  const durationMs = buffer.duration * 1000

  return {
    buffer,
    durationMs,
    peaks: waveformPeaks(
      { samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate },
      Math.max(1, Math.ceil(durationMs / PEAK_MS)),
    ),
  }
}

/* Offline, so it needs no tap first. Recorded takes are mono. */
async function decodeTrack(blob: Blob): Promise<TrackSound> {
  const context = new OfflineAudioContext(1, 1, MIX_SAMPLE_RATE)

  return toTrackSound(await context.decodeAudioData(await blob.arrayBuffer()))
}

/* In the singer's own voice, and exactly as long as it was sung, so the trim
 * and the splits still fit */
async function changeTuning(
  { buffer }: TrackSound,
  pitchTrack: PitchTrack,
  { transpose, isAutotuneOn }: Tuning,
): Promise<TrackSound> {
  const { sampleRate } = buffer
  const samples = await retuneOffPage(
    { samples: buffer.getChannelData(0), sampleRate },
    pitchTrack,
    { isAutotuneOn, transpose },
  )
  const changed = new AudioBuffer({ length: samples.length, sampleRate })
  /* The worker's samples are never in shared memory, which is all the wider
   * type leaves open */
  changed.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)

  return toTrackSound(changed)
}

/*
 * The tracks' sound in the key picked, autotuned or not, ready to play and draw. Each take is
 * read once, however often its settings change, and copies share it. While a
 * new one is made, the track keeps the sound it had.
 */
export function useTrackSounds(tracks: () => readonly (Track | null)[]) {
  /* By take, so a removed track's sound is let go */
  const soundsByBlob = shallowRef<ReadonlyMap<Blob, SoundsByTuning>>(new Map())
  const workByBlob = new Map<Blob, TakeWork>()
  /* Slots whose sound is being made */
  const busySlots = new Set<number>()

  /* undefined: not made yet */
  const madeSound = (track: Track) =>
    soundsByBlob.value.get(track.take.blob)?.get(tuningKey(track))

  const isUsed = (blob: Blob, tuning: string) =>
    tracks().some(
      (track) =>
        track?.take.blob === blob &&
        (tuning === AS_SUNG || tuningKey(track) === tuning),
    )

  function remember(blob: Blob, tuning: string, sound: TrackSound | null) {
    if (!isUsed(blob, tuning)) return

    const sounds = new Map(soundsByBlob.value.get(blob)).set(tuning, sound)
    soundsByBlob.value = new Map(soundsByBlob.value).set(blob, sounds)
  }

  /* A minute of sound is about 11 MB, so those no track uses are let go. As
   * sung stays: every other one is made from it. */
  function forgetUnused() {
    const kept = new Map<Blob, SoundsByTuning>()
    for (const [blob, sounds] of soundsByBlob.value) {
      const used = [...sounds].filter(([tuning]) => isUsed(blob, tuning))
      if (used.length > 0) kept.set(blob, new Map(used))
    }
    soundsByBlob.value = kept
    for (const blob of workByBlob.keys()) {
      if (!isUsed(blob, AS_SUNG)) workByBlob.delete(blob)
    }
  }

  async function make(track: Track) {
    const { blob } = track.take
    const tuning = tuningKey(track)
    const work = workByBlob.get(blob) ?? {}
    workByBlob.set(blob, work)

    let asSung: TrackSound
    try {
      asSung = await (work.asSung ??= decodeTrack(blob))
      remember(blob, AS_SUNG, asSung)
    } catch {
      remember(blob, AS_SUNG, null)
      remember(blob, tuning, null)

      return
    }
    if (tuning === AS_SUNG) return

    try {
      work.pitchTrack ??= decodeTake(blob).then(findPitchTrackOffPage)
      const changed = await changeTuning(asSung, await work.pitchTrack, track)
      remember(blob, tuning, changed)
    } catch {
      remember(blob, tuning, null)
    }
  }

  /* One at a time for each track, then the newest pick: quick taps don't make
   * every key on the way */
  async function makeNewest(slot: number) {
    if (busySlots.has(slot)) return

    busySlots.add(slot)
    let track = tracks()[slot]
    while (track && madeSound(track) === undefined) {
      await make(track)
      track = tracks()[slot]
    }
    busySlots.delete(slot)
  }

  watch(
    tracks,
    (current) => {
      forgetUnused()
      for (const slot of current.keys()) void makeNewest(slot)
    },
    { immediate: true },
  )

  /* What each track sounded like last, to go on with until the new one is made */
  const lastSounds = shallowRef<
    readonly ({ blob: Blob; sound: TrackSound } | null)[]
  >([])
  /* Sync, so no one sees a track without its sound in between */
  watch(
    () => tracks().map((track) => track && (madeSound(track) ?? null)),
    (made) => {
      lastSounds.value = tracks().map((track, slot) => {
        const sound = made[slot]
        if (track && sound) return { blob: track.take.blob, sound }

        const last = lastSounds.value[slot]

        return last && last.blob === track?.take.blob ? last : null
      })
    },
    { immediate: true, flush: 'sync' },
  )

  const sounds = computed(() =>
    tracks().map((track, slot) => {
      if (!track) return null

      const made = madeSound(track)
      if (made !== undefined) return made

      const last = lastSounds.value[slot]

      return last && last.blob === track.take.blob ? last.sound : null
    }),
  )
  const failures = computed(() =>
    tracks().map((track): TrackFailure | null => {
      if (!track || madeSound(track) !== null) return null

      const asSung = soundsByBlob.value.get(track.take.blob)?.get(AS_SUNG)

      if (!asSung) return 'take'

      return track.isAutotuneOn ? 'autotune' : 'key'
    }),
  )
  /* Still sounding as before the last pick */
  const changingSlots = computed(() =>
    tracks().map(
      (track, slot) =>
        track !== null &&
        madeSound(track) === undefined &&
        sounds.value[slot] !== null,
    ),
  )
  /* A track has nothing to play yet */
  const isReading = computed(() =>
    tracks().some(
      (track, slot) =>
        track && madeSound(track) === undefined && sounds.value[slot] === null,
    ),
  )
  const mixTracks = computed<(MixTrack | null)[]>(() =>
    tracks().map((track, slot) => {
      const sound = sounds.value[slot]

      return track && sound ? { ...track, buffer: sound.buffer } : null
    }),
  )

  return { sounds, failures, changingSlots, isReading, mixTracks }
}
