import { decodeTake } from '@/components/song-analyser/decodeTake'
import type {
  PitchTrack,
  TakeSource,
} from '@/components/song-analyser/pitchTrack'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  encodeWav,
  type WavBitDepth,
} from '@/components/song-analyser/wavEncoder'

import { planCartoonShift } from './autotune'
import type { SemitoneCurve } from './pitchShift'
import {
  findPitchTrackOffPage,
  retuneOffPage,
  shiftPitchOffPage,
  stretchTimeOffPage,
} from './pitchWorkerClient'
import { limitPeak, renderEffect } from './renderEffect'
import { trimSamples } from './trim'
import { waveformPeaks } from './waveformPeaks'
import {
  cartoonKeyShift,
  fileNameSuffix,
  isCartoonShift,
  isRetuned,
  isUnchanged,
  renderKey,
  retuneTranspose,
  SPEED_AS_SUNG,
  type EffectSettings,
} from './voiceEffects'

/* Renders kept for flipping back and forth between effects and takes. A minute of
 * 16-bit sound is about 6 MB, so four stay small even for long uploads. */
export const MAX_CACHED_RENDERS = 4
/* Most phone and laptop mics record at 48 kHz, so a recorded take decodes as
 * it is. Uploads at 44.1 kHz are resampled once, on decode. */
const EFFECTS_SAMPLE_RATE = 48000
/* Where a WAV header keeps its bits per sample */
const WAV_BITS_PER_SAMPLE_OFFSET = 34
/* Bars in the trim bar: about 4px each on a phone, fine enough to see where
 * the singing starts and stops */
const WAVEFORM_BAR_COUNT = 80

/* The suffix names the effect in download names, and travels with the file
 * so a name never describes an effect still rendering. */
export type RenderedTake = {
  blob: Blob
  mimeType: string
  fileNameSuffix?: string
  /* Where the sound starts in the whole take; none when it is all kept */
  startMs?: number
  /* How many ms of the take one ms of the file plays, 0.5 at half speed;
   * none at the speed sung */
  speed?: number
}

type DecodedTake = { source: TakeSource; bitDepth: WavBitDepth }

/* Slow work done once per take, kept with the take it belongs to */
type TakeWork = {
  /* Tells takes apart in the render cache */
  id: number
  decoded?: Promise<DecodedTake>
  track?: Promise<PitchTrack>
  /* The last retune only: a whole take per transpose step adds up fast while
   * the slider moves, and the finished renders are cached anyway. */
  retuned?: { key: string; result: Promise<TakeSource> }
}

/* A Studio recording stays Studio with an effect on; everything else, uploads
 * included, comes out as Standard. */
async function readBitDepth(take: Take): Promise<WavBitDepth> {
  if (!take.mimeType.startsWith('audio/wav')) return 16

  const header = new DataView(
    await take.blob.slice(0, WAV_BITS_PER_SAMPLE_OFFSET + 2).arrayBuffer(),
  )

  return header.getUint16(WAV_BITS_PER_SAMPLE_OFFSET, true) === 24 ? 24 : 16
}

/* The take as it was sung, its own file untouched */
function asSung(take: Take): RenderedTake {
  return { blob: take.blob, mimeType: take.mimeType }
}

async function decodeForEffects(take: Take): Promise<DecodedTake> {
  const [source, bitDepth] = await Promise.all([
    decodeTake(take.blob, EFFECTS_SAMPLE_RATE),
    readBitDepth(take),
  ])

  return { source, bitDepth }
}

/*
 * The take with the chosen effect on it, as a file to play and download.
 *
 * Every render starts from the raw take, so effects never pile up. Autotune
 * and a voice-keeping key change come first, as one retune kept on its own,
 * so trying effects on a retuned take doesn't retune again each time. The
 * pitch the retune follows is found once per take, so moving the Key slider
 * only retunes. A cartoon key change needs no pitch: it shifts the part kept,
 * just before the effect. Voice uses both passes (see cartoonShift). A new
 * speed stretches the part kept after that, and before the effect, so an
 * echo or a tremolo keeps its own pace. Renders run
 * offline, much faster than the take plays, and are kept by their settings, so
 * going back to an effect already heard is instant, and so is going back to
 * another take. A render that finishes after the singer has picked something
 * else is kept for later but not shown.
 *
 * A take just picked shows as sung until its render is ready, never as the
 * take before it: the player names its downloads after the take picked.
 */
export function useEffectRender(
  take: Readonly<Ref<Take | null>>,
  settings: Readonly<Ref<EffectSettings>>,
) {
  const rendered = shallowRef<RenderedTake | null>(null)
  const isRendering = ref(false)
  const hasFailed = ref(false)
  /* The take's length, for the trim handles; null until it is decoded. */
  const durationMs = ref<number | null>(null)
  /* The raw take's loudness for the trim bar, so it stays put when the effect
   * changes; null until it is decoded. */
  const waveform = shallowRef<number[] | null>(null)

  /* Map keeps insertion order: the first key is the one used longest ago. */
  const cache = new Map<string, RenderedTake>()
  /* Keyed by the take, not one shared slot: a render still running for an
   * earlier take must never fill in the new take's decode or autotune. */
  const workByTake = new WeakMap<Take, TakeWork>()
  let takeCount = 0
  let requestCount = 0

  function workFor(currentTake: Take): TakeWork {
    let work = workByTake.get(currentTake)
    if (!work) {
      work = { id: takeCount++ }
      workByTake.set(currentTake, work)
    }

    return work
  }

  /* The samples run to many MB a take, and several takes stay in memory, so
   * only the take on screen keeps its own. The pitch found is small and slow
   * to find again: it stays. */
  function dropSamples(otherTake: Take) {
    const work = workByTake.get(otherTake)
    if (!work) return

    work.decoded = undefined
    work.retuned = undefined
  }

  function decodedFor(currentTake: Take) {
    const work = workFor(currentTake)
    work.decoded ??= decodeForEffects(currentTake)

    return work.decoded
  }

  /* Decoded as soon as the take arrives, Original included, so the trim
   * handles know the length. The render reuses this decode. */
  async function measureDuration(currentTake: Take) {
    try {
      const { source } = await decodedFor(currentTake)
      if (take.value !== currentTake) return

      durationMs.value = (source.samples.length / source.sampleRate) * 1000
      waveform.value = waveformPeaks(source, WAVEFORM_BAR_COUNT)
    } catch {
      /* update() reports a take that can't be decoded */
    }
  }

  function remember(key: string, result: RenderedTake) {
    cache.delete(key)
    cache.set(key, result)
    while (cache.size > MAX_CACHED_RENDERS) {
      cache.delete(cache.keys().next().value!)
    }
  }

  /* The pitch is found at the analysis rate, like the Song Analyser does,
   * and the full-quality take is retuned, both in the pitch worker. */
  function trackFor(currentTake: Take) {
    const work = workFor(currentTake)
    work.track ??= decodeTake(currentTake.blob).then(findPitchTrackOffPage)

    return work.track
  }

  function retunedFor(
    currentTake: Take,
    source: TakeSource,
    current: EffectSettings,
  ) {
    const work = workFor(currentTake)
    const options = {
      isAutotuneOn: current.isAutotuneOn,
      transpose: retuneTranspose(current),
    }
    const key = `${options.isAutotuneOn}|${options.transpose}`

    if (work.retuned?.key !== key) {
      work.retuned = {
        key,
        result: trackFor(currentTake)
          .then((track) => retuneOffPage(source, track, options))
          .then((samples) => ({ samples, sampleRate: source.sampleRate })),
      }
    }

    return work.retuned.result
  }

  /* A plain cartoon key change moves the whole part kept. With Voice, the
   * shift follows the pitch found, so it moves only the notes the retune
   * takes back down. */
  async function cartoonShiftFor(
    currentTake: Take,
    current: EffectSettings,
    kept: TakeSource,
  ): Promise<number | SemitoneCurve> {
    const keySemitones = cartoonKeyShift(current)
    if (current.voiceColour === 0) return keySemitones

    return planCartoonShift(await trackFor(currentTake), {
      keySemitones,
      voiceColour: current.voiceColour,
      startMs: current.trim?.startMs ?? 0,
      durationMs: (kept.samples.length / kept.sampleRate) * 1000,
    })
  }

  async function renderFor(
    currentTake: Take,
    current: EffectSettings,
  ): Promise<RenderedTake> {
    const { source, bitDepth } = await decodedFor(currentTake)
    /* The retune follows the pitch of the whole take, then the trim cuts it,
     * so moving the handles never retunes again. The effect comes last, so
     * an echo rings on past the end of the part kept. */
    const tuned = isRetuned(current)
      ? await retunedFor(currentTake, source, current)
      : source
    const kept = current.trim ? trimSamples(tuned, current.trim) : tuned
    const shifted = isCartoonShift(current)
      ? {
          samples: limitPeak(
            await shiftPitchOffPage(
              kept,
              await cartoonShiftFor(currentTake, current, kept),
            ),
          ),
          sampleRate: kept.sampleRate,
        }
      : kept
    const speed = current.speed / SPEED_AS_SUNG
    const base =
      speed === 1
        ? shifted
        : {
            samples: await stretchTimeOffPage(shifted, speed),
            sampleRate: shifted.sampleRate,
          }
    const samples = await renderEffect(base, current, {
      bass: current.bass,
      treble: current.treble,
    })

    return {
      blob: encodeWav(samples, source.sampleRate, bitDepth),
      mimeType: 'audio/wav',
      fileNameSuffix: fileNameSuffix(current),
      startMs: current.trim?.startMs,
      speed: speed === 1 ? undefined : speed,
    }
  }

  async function update() {
    const requestId = ++requestCount
    const currentTake = take.value
    const current = settings.value
    hasFailed.value = false
    isRendering.value = false

    if (!currentTake) {
      rendered.value = null

      return
    }

    if (isUnchanged(current)) {
      rendered.value = asSung(currentTake)

      return
    }

    const key = `${workFor(currentTake).id}|${renderKey(current)}`
    const cached = cache.get(key)
    if (cached) {
      remember(key, cached)
      rendered.value = cached

      return
    }

    isRendering.value = true
    try {
      const result = await renderFor(currentTake, current)
      remember(key, result)
      if (requestId === requestCount) rendered.value = result
    } catch {
      /* A file the browser can't decode stays undecodable: try again only
       * after the next take. */
      if (requestId === requestCount) hasFailed.value = true
    } finally {
      if (requestId === requestCount) isRendering.value = false
      /* It may have decoded or retuned again after the singer left it */
      if (take.value !== currentTake) dropSamples(currentTake)
    }
  }

  /* Registered first, so it runs before the render for the new take */
  watch(
    take,
    (currentTake, previousTake) => {
      if (previousTake) dropSamples(previousTake)
      rendered.value = currentTake ? asSung(currentTake) : null
      durationMs.value = null
      waveform.value = null
      if (currentTake) void measureDuration(currentTake)
    },
    { immediate: true },
  )
  watch([take, settings], update, { immediate: true })

  return {
    rendered: shallowReadonly(rendered),
    isRendering: readonly(isRendering),
    hasFailed: readonly(hasFailed),
    durationMs: readonly(durationMs),
    waveform: shallowReadonly(waveform),
  }
}
