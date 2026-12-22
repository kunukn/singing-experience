import { stretchTimeOffPage } from '@/components/voice-effects/pitchWorkerClient'

import type { MixTrack } from './mixDown'
import { createMonoBuffer } from './monoBuffer'
import { MAX_TRACKS } from './tracks'

/* Speeds are fractions here: 0.5 is half the speed sung */
export const AS_SUNG = 1

/* The tracks as they are heard: at another speed each has a stretched sound,
 * and its timing counts in ms of that. null where there is nothing to hear. */
export type PlayedTracks = {
  speed: number
  tracks: readonly (MixTrack | null)[]
}

function atSpeed(
  track: MixTrack,
  buffer: AudioBuffer,
  speed: number,
): MixTrack {
  const { offsetMs, trim, splits } = track

  return {
    ...track,
    buffer,
    offsetMs: offsetMs / speed,
    trim: trim && { startMs: trim.startMs / speed, endMs: trim.endMs / speed },
    splits: splits.map(({ takeMs, shiftMs }) => ({
      takeMs: takeMs / speed,
      shiftMs: shiftMs / speed,
    })),
  }
}

async function stretch(buffer: AudioBuffer, speed: number) {
  const { sampleRate } = buffer
  const samples = await stretchTimeOffPage(
    { samples: buffer.getChannelData(0), sampleRate },
    speed,
  )

  return createMonoBuffer(samples, sampleRate)
}

/*
 * The tracks at the speed picked, on the same notes. Each track is stretched
 * by itself, not the finished mix: the stretch follows the pitch of one voice,
 * and this way a track can still be moved or turned down while it plays.
 *
 * Until every track is ready at a new speed they all go on at the one before,
 * so they never come apart. A track that is new, or in a new key, joins once it
 * is ready, or sounds as it did until then.
 */
export function useTracksAtSpeed(
  tracks: () => readonly (MixTrack | null)[],
  speed: () => number,
) {
  /* What is heard now, one stretched sound for each slot. None as sung. */
  const ready = shallowRef<{
    speed: number
    buffers: readonly (AudioBuffer | null)[]
  }>({ speed: AS_SUNG, buffers: [] })
  const isChanging = ref(false)
  const hasFailed = ref(false)
  /* By the sound they are made from, all at `stretchesSpeed`. At half speed a
   * minute takes about 23 MB, so no other speed is kept. */
  const stretches = new Map<AudioBuffer, Promise<AudioBuffer>>()
  let stretchesSpeed = AS_SUNG
  let requestCount = 0

  async function prepare() {
    const requestId = ++requestCount
    const newSpeed = speed()
    const sources = tracks().map((track) => track?.buffer ?? null)
    hasFailed.value = false
    if (newSpeed !== stretchesSpeed) stretches.clear()
    stretchesSpeed = newSpeed
    for (const source of stretches.keys()) {
      if (!sources.includes(source)) stretches.delete(source)
    }

    if (newSpeed === AS_SUNG) {
      ready.value = { speed: AS_SUNG, buffers: [] }
      isChanging.value = false

      return
    }

    isChanging.value = true
    try {
      const buffers: (AudioBuffer | null)[] = []
      /* One at a time, so a newer pick waits for one track at most */
      for (const source of sources) {
        if (source && !stretches.has(source)) {
          stretches.set(source, stretch(source, newSpeed))
        }
        buffers.push(source && (await stretches.get(source)!))
        if (requestId !== requestCount) return
      }
      ready.value = { speed: newSpeed, buffers }
    } catch {
      if (requestId !== requestCount) return

      stretches.clear()
      hasFailed.value = true
    }
    isChanging.value = false
  }

  /* A source for each slot: volume and moves replace the list of tracks, and
   * need no new stretch */
  watch(
    [
      speed,
      ...Array.from(
        { length: MAX_TRACKS },
        (_, slot) => () => tracks()[slot]?.buffer,
      ),
    ],
    () => void prepare(),
    { immediate: true },
  )

  const played = computed<PlayedTracks>(() => {
    const { speed: readySpeed, buffers } = ready.value
    if (readySpeed === AS_SUNG) return { speed: AS_SUNG, tracks: tracks() }

    return {
      speed: readySpeed,
      tracks: tracks().map((track, slot) => {
        const buffer = buffers[slot]

        return track && buffer ? atSpeed(track, buffer, readySpeed) : null
      }),
    }
  })

  return {
    played,
    isChangingSpeed: readonly(isChanging),
    hasSpeedFailed: readonly(hasFailed),
  }
}
