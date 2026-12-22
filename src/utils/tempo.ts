/* In place of a tempo, in a program where the singer can do without one */
export const NO_BEAT = 0

/* What a program lets the singer pick as its tempo */
export type TempoOptions = {
  /* Any whole BPM in between */
  minBpm: number
  maxBpm: number
  /* Where the tempo starts when a beat is first switched on */
  defaultBpm: number
  /* Lowest first: they sit side by side under the slider, not in a dropdown */
  presets: readonly number[]
  /* Beats at the BPM, so 2 in 6/8 when the BPM counts dotted quarters */
  beatsPerBar: number
  /* Whether NO_BEAT can be picked too */
  hasNoBeat: boolean
}

export function isAllowedTempo(bpm: number, options: TempoOptions): boolean {
  if (bpm === NO_BEAT) return options.hasNoBeat

  return Number.isInteger(bpm) && bpm >= options.minBpm && bpm <= options.maxBpm
}
