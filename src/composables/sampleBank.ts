import type * as ToneType from 'tone'
import { fadeOutAndDispose } from './audioStopFade'

type SampleBankOptions = {
  /* Note name → file, e.g. { 'D#2': 'Ds2.mp3' } */
  urls: Record<string, string>
  baseUrl: string
  volumeDb: number
  /* Natural decay tail when a note's duration ends */
  releaseS: number
}

export type SampleBank = {
  /* Fetches and decodes the samples, once */
  load: (tone: typeof ToneType) => Promise<void>
  /* The sampler to play through. Only after load() has resolved. */
  getSampler: () => ToneType.Sampler
  /* Fades out everything sounding or queued and drops the sampler */
  stop: () => void
}

/*
 * Samples fetched and decoded once, played through a Tone.Sampler that stop()
 * throws away. A Sampler cannot cancel notes it has queued — releaseAll() ends
 * only the sounding ones, over its full release — and muting it instead lets a
 * ringing tail or a queued note come back when the volume is restored. So
 * stop() fades the sampler out and disposes it, and the next note builds a
 * fresh one from the same buffers, with no refetch.
 */
export function createSampleBank(options: SampleBankOptions): SampleBank {
  let tone: typeof ToneType | null = null
  let buffers: ToneType.ToneAudioBuffers | null = null
  let loadPromise: Promise<void> | null = null
  let sampler: ToneType.Sampler | null = null

  function load(toneModule: typeof ToneType): Promise<void> {
    if (loadPromise) return loadPromise

    tone = toneModule
    loadPromise = new Promise<void>((resolve) => {
      buffers = new toneModule.ToneAudioBuffers({
        urls: options.urls,
        baseUrl: options.baseUrl,
        onload: () => resolve(),
      })
      if (buffers.loaded) resolve()
    })

    return loadPromise
  }

  function getSampler(): ToneType.Sampler {
    if (sampler) return sampler

    if (!tone || !buffers) throw new Error('Sample bank played before load()')

    const loadedBuffers = buffers
    /* The Sampler wraps each buffer in its own ToneAudioBuffer, so disposing
     * it leaves these, and the decoded audio, for the next one. */
    const urls = Object.fromEntries(
      Object.keys(options.urls).map((note) => [note, loadedBuffers.get(note)]),
    )
    sampler = new tone.Sampler({
      urls,
      volume: options.volumeDb,
      release: options.releaseS,
    }).toDestination()

    return sampler
  }

  function stop(): void {
    if (!sampler || !tone) return

    fadeOutAndDispose(tone, [sampler])
    sampler = null
  }

  return { load, getSampler, stop }
}
