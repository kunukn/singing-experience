import type * as ToneType from 'tone'

/*
 * Turns the Sound volume slider (0%–100%) into decibels. Loudness sounds
 * about half as loud for every 10 dB taken off, so each halving of the slider
 * takes off 10 dB: 50% sounds half as loud as 100%, 25% a quarter (−20 dB) and
 * 10% about a tenth (−33 dB). A plain linear gain would put 50% at only −6 dB,
 * so the top half of the slider would hardly change anything. 0% comes out as
 * −Infinity dB, a gain of exactly 0: silence, with no special case.
 */
export function playbackVolumeToDecibels(volume: number): number {
  return 10 * Math.log2(volume)
}

/* The same level as a Web Audio gain: 10^(dB/20). */
export function playbackVolumeToGain(volume: number): number {
  return 10 ** (playbackVolumeToDecibels(volume) / 20)
}

/* Long enough that dragging the slider glides instead of stepping (a step in
 * a sounding note clicks), short enough to feel instant. */
const VOLUME_RAMP_S = 0.05

let boundTone: typeof ToneType | null = null

/*
 * Puts the setting on Tone's output, which every synth and sampler feeds
 * (tone engine, guitar, ukulele), and keeps it in step. Each of those loads
 * Tone on first use, so each calls this; only the first call does anything.
 */
export function bindTonePlaybackVolume(tone: typeof ToneType): void {
  if (boundTone === tone) return

  boundTone = tone
  const { playbackVolume } = useSettings()
  const outputVolume = tone.getDestination().volume
  outputVolume.value = playbackVolumeToDecibels(playbackVolume.value)
  watch(playbackVolume, (volume) => {
    /* immediate(), not now(): now() is 100 ms ahead, a lag on the slider.
     * At 0% the target is −Infinity dB; Tone ends that ramp on its floor of
     * −140 dB instead, which nobody can hear. */
    outputVolume.rampTo(
      playbackVolumeToDecibels(volume),
      VOLUME_RAMP_S,
      tone.immediate(),
    )
  })
}

/*
 * The same setting for sound played on its own AudioContext, outside Tone.
 * Returns a gain node feeding the speakers, kept in step with the setting:
 * connect the sound to it. Call stop() when the context is closed.
 */
export function createPlaybackVolumeNode(context: AudioContext): {
  input: GainNode
  stop: () => void
} {
  const { playbackVolume } = useSettings()
  const input = context.createGain()
  input.gain.value = playbackVolumeToGain(playbackVolume.value)
  input.connect(context.destination)
  const stop = watch(playbackVolume, (volume) => {
    /* A time constant of a third of the ramp gets within 5% in the ramp time */
    input.gain.setTargetAtTime(
      playbackVolumeToGain(volume),
      context.currentTime,
      VOLUME_RAMP_S / 3,
    )
  })

  return { input, stop }
}
