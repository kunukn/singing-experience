import { decodeTake } from '@/components/song-analyser/decodeTake'
import type { TakeSource } from '@/components/song-analyser/pitchTrack'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  encodeWav,
  type WavBitDepth,
} from '@/components/song-analyser/wavEncoder'

import { autotune } from './autotune'
import { renderEffect } from './renderEffect'
import {
  fileNameSuffix,
  isUnchanged,
  renderKey,
  type EffectSettings,
} from './voiceEffects'

/* Renders kept for flipping back and forth between effects. A minute of
 * 16-bit sound is about 6 MB, so four stay small even for long uploads. */
export const MAX_CACHED_RENDERS = 4
/* Most phone and laptop mics record at 48 kHz, so a recorded take decodes as
 * it is. Uploads at 44.1 kHz are resampled once, on decode. */
const EFFECTS_SAMPLE_RATE = 48000
/* Where a WAV header keeps its bits per sample */
const WAV_BITS_PER_SAMPLE_OFFSET = 34

/* The suffix names the effect in download names, and travels with the file
 * so a name never describes an effect still rendering. */
export type RenderedTake = {
  blob: Blob
  mimeType: string
  fileNameSuffix?: string
}

type DecodedTake = { source: TakeSource; bitDepth: WavBitDepth }

/* Slow work done once per take, kept with the take it belongs to */
type TakeWork = {
  decoded?: Promise<DecodedTake>
  autotuned?: Promise<TakeSource>
}

/*
 * Resolves once the page has painted, so "Adding the effect…" shows before
 * pitch shifting or autotune holds the main thread. A frame callback runs just
 * before a paint, so the timeout inside it lands just after. Hidden tabs run
 * no frames: the outer timeout goes ahead without one.
 */
const HIDDEN_TAB_WAIT_MS = 50

function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, HIDDEN_TAB_WAIT_MS)
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(fallback)
        resolve()
      }, 0),
    )
  })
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
 * comes first and is kept on its own, so trying effects on an autotuned take
 * doesn't find the pitch again each time. Renders run
 * offline, much faster than the take plays, and are kept by their settings, so
 * going back to an effect already heard is instant. A render that finishes
 * after the singer has picked something else is kept for later but not shown.
 */
export function useEffectRender(
  take: Readonly<Ref<Take | null>>,
  settings: Readonly<Ref<EffectSettings>>,
) {
  const rendered = shallowRef<RenderedTake | null>(null)
  const isRendering = ref(false)
  const hasFailed = ref(false)

  /* Map keeps insertion order: the first key is the one used longest ago. */
  const cache = new Map<string, RenderedTake>()
  /* Keyed by the take, not one shared slot: a render still running for an
   * earlier take must never fill in the new take's decode or autotune. */
  const workByTake = new WeakMap<Take, TakeWork>()
  let requestCount = 0

  function workFor(currentTake: Take): TakeWork {
    let work = workByTake.get(currentTake)
    if (!work) {
      work = {}
      workByTake.set(currentTake, work)
    }

    return work
  }

  function remember(key: string, result: RenderedTake) {
    cache.delete(key)
    cache.set(key, result)
    while (cache.size > MAX_CACHED_RENDERS) {
      cache.delete(cache.keys().next().value!)
    }
  }

  /* The pitch is found at the analysis rate, like the Song Analyser does,
   * and the full-quality take is retuned. */
  function autotuneOnce(currentTake: Take, source: TakeSource) {
    const work = workFor(currentTake)
    work.autotuned ??= decodeTake(currentTake.blob)
      .then((trackSource) => autotune(source, trackSource))
      .then((samples) => ({ samples, sampleRate: source.sampleRate }))

    return work.autotuned
  }

  async function renderFor(
    currentTake: Take,
    current: EffectSettings,
  ): Promise<RenderedTake> {
    const work = workFor(currentTake)
    work.decoded ??= decodeForEffects(currentTake)
    const { source, bitDepth } = await work.decoded
    await afterPaint()
    const base = current.isAutotuneOn
      ? await autotuneOnce(currentTake, source)
      : source
    const samples = await renderEffect(base, current.effect, current.amount)

    return {
      blob: encodeWav(samples, source.sampleRate, bitDepth),
      mimeType: 'audio/wav',
      fileNameSuffix: fileNameSuffix(current),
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
      rendered.value = {
        blob: currentTake.blob,
        mimeType: currentTake.mimeType,
      }

      return
    }

    const key = renderKey(current)
    const cached = cache.get(key)
    if (cached) {
      remember(key, cached)
      rendered.value = cached

      return
    }

    isRendering.value = true
    try {
      const result = await renderFor(currentTake, current)
      /* A new take cleared the cache while this one rendered */
      if (take.value !== currentTake) return

      remember(key, result)
      if (requestId === requestCount) rendered.value = result
    } catch {
      /* A file the browser can't decode stays undecodable: try again only
       * after the next take. */
      if (requestId === requestCount) hasFailed.value = true
    } finally {
      if (requestId === requestCount) isRendering.value = false
    }
  }

  /* Registered first, so it runs before the render for the new take */
  watch(take, () => {
    cache.clear()
  })
  watch([take, settings], update, { immediate: true })

  return {
    rendered: shallowReadonly(rendered),
    isRendering: readonly(isRendering),
    hasFailed: readonly(hasFailed),
  }
}
