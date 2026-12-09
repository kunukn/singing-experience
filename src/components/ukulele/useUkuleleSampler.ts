import { noteToFrequency, type NoteName } from '@/utils/noteUtils'
import type * as ToneType from 'tone'
import { createSampleBank } from '@/composables/sampleBank'

/*
 * Module-level singleton — survives component re-mounts so samples are never
 * fetched twice. Lazy: nothing loads until the first play() call.
 */
let toneModule: typeof ToneType | null = null

const UKULELE_RING_S = 3 // open string rings for ~3 seconds
const SAMPLER_VOLUME_DB = -6 // dB — reference level for all ukulele samples

/* Defers AudioContext creation until the first user gesture (play call).
 * A static top-level import would create the AudioContext on page load,
 * which browsers block and warn about before a user gesture. */
async function requireTone(): Promise<typeof ToneType> {
  if (!toneModule) {
    toneModule = await import('tone')
    bindTonePlaybackVolume(toneModule)
  }

  return toneModule
}

/* Samples cover both Low G (G3) and High G (G4) tunings. */
const SAMPLE_URLS: Record<string, string> = {
  G3: 'G3.mp3', // Low G tuning
  G4: 'G4.mp3', // High G tuning
  C4: 'C4.mp3',
  E4: 'E4.mp3',
  A4: 'A4.mp3',
}

const bank = createSampleBank({
  urls: SAMPLE_URLS,
  baseUrl: `${import.meta.env.BASE_URL}sounds/ukulele/`,
  volumeDb: SAMPLER_VOLUME_DB,
  releaseS: 1.5, // natural decay tail after release
})

type UseUkuleleSamplerOptions = {
  /* Frequency of A4 the samples are retuned to. Defaults to 440 (as recorded). */
  referenceA4?: MaybeRefOrGetter<number>
}

export function useUkuleleSampler(options: UseUkuleleSamplerOptions = {}) {
  const isPlaying = ref(false)
  let stopTimer: ReturnType<typeof setTimeout> | null = null

  function stop(): void {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }
    bank.stop() // fades out the ringing string; the next note builds afresh
    isPlaying.value = false
  }

  async function play(note: NoteName, octave: number): Promise<void> {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }

    const tone = await requireTone()
    if (tone.getContext().state === 'suspended') await tone.start()

    await bank.load(tone)

    /* Hz rather than a note name, so a non-440 reference shifts the sample */
    bank
      .getSampler()
      .triggerAttackRelease(
        noteToFrequency(note, octave, toValue(options.referenceA4)),
        UKULELE_RING_S,
      )
    isPlaying.value = true
    stopTimer = setTimeout(() => {
      isPlaying.value = false
      stopTimer = null
    }, UKULELE_RING_S * 1000)
  }

  return { play, stop, isPlaying: readonly(isPlaying) }
}
