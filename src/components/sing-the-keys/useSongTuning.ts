import type { MaybeRefOrGetter } from 'vue'
import {
  rangeOffsetForLowestMidi,
  sungMidiRange,
  tonicMidiForRange,
  type Song,
} from './singTheKeysSongs'

type SongTuningOptions = {
  /* Fractional MIDI of the live sung pitch, or null for silence */
  sungMidi: MaybeRefOrGetter<number | null>
  song: MaybeRefOrGetter<Song>
  onTuned: (rangeOffset: number) => void
}

/**
 * "Tune" for Sing the Keys: the singer holds their lowest comfortable note and
 * the song is moved so its lowest note is that one.
 */
export function useSongTuning({ sungMidi, song, onTuned }: SongTuningOptions) {
  return useNoteTuning({
    sungMidi,
    onHeld: (heldMidi) => {
      const currentSong = toValue(song)
      const { offset, isClamped } = rangeOffsetForLowestMidi(
        currentSong,
        heldMidi,
      )
      onTuned(offset)
      if (!isClamped) return 'exact'

      const { lowestMidi } = sungMidiRange(
        currentSong,
        tonicMidiForRange(currentSong, offset),
      )

      return heldMidi < lowestMidi ? 'tooLow' : 'tooHigh'
    },
  })
}
