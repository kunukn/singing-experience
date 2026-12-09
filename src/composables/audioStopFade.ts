import type * as ToneType from 'tone'

/* Stopping fades a sound out rather than cutting it: 15 ms is too short to hear
 * as a fade but smooths the step that would click. The nodes are disposed once
 * the fade has run, with margin for the timer. See
 * docs/research/audio-stop-clicks-2026-12-09.md. */
export const STOP_FADE_S = 0.015
export const STOP_DISPOSE_DELAY_MS = 40

/* Anything with a Tone volume: Synth, PolySynth, MonoSynth, FMSynth, Sampler */
type FadeableNode = {
  volume: ToneType.Param<'decibels'>
  dispose: () => unknown
}

/*
 * Fades `nodes` to silence, then disposes them along with `followers`, the
 * nodes only they feed (a bus compressor). Dropping a sounding voice straight
 * to zero is a step in the waveform, heard as a click. The fade starts on the
 * raw clock (immediate), not now(): now() is 100 ms ahead, so the fade would
 * begin after the dispose had already cut the voice. Callers drop their
 * references at once, so new playback builds fresh nodes and never meets
 * fading ones.
 */
export function fadeOutAndDispose(
  tone: typeof ToneType,
  nodes: FadeableNode[],
  followers: Array<{ dispose: () => unknown }> = [],
): void {
  if (nodes.length + followers.length === 0) return

  const now = tone.immediate()
  for (const node of nodes) {
    try {
      node.volume.cancelScheduledValues(now)
      /* Linear: rampTo() ramps decibels exponentially, which never reaches 0 */
      node.volume.linearRampTo(-Infinity, STOP_FADE_S, now)
    } catch {
      /* noop — the node is disposed below either way */
    }
  }

  setTimeout(() => {
    for (const node of [...nodes, ...followers]) {
      try {
        node.dispose()
      } catch {
        /* noop — disposing an already-disposed node is harmless */
      }
    }
  }, STOP_DISPOSE_DELAY_MS)
}
