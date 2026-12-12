import { describe, expect, it } from 'vitest'
import { chordNameOf } from './toneChord'

/* MIDI: C3 48, E3 52, G3 55, A3 57, C4 60, E4 64 */
describe('chordNameOf', () => {
  it('names a root-position triad', () => {
    expect(chordNameOf([48, 52, 55])).toBe('C')
  })

  it('names the chord whatever order the tones arrive in', () => {
    expect(chordNameOf([55, 48, 52])).toBe('C')
  })

  it('writes an inversion as a slash chord over its bass', () => {
    expect(chordNameOf([52, 55, 60])).toBe('C/E')
  })

  it('ignores octave doublings', () => {
    expect(chordNameOf([48, 52, 55, 60, 64])).toBe('C')
  })

  it('names a minor triad', () => {
    expect(chordNameOf([57, 60, 64])).toBe('Am')
  })

  it('names nothing for two notes, which fit a dozen chords', () => {
    expect(chordNameOf([48, 52])).toBeNull()
  })

  it('names nothing for a cluster no chord contains', () => {
    /* C, C♯, D */
    expect(chordNameOf([48, 49, 50])).toBeNull()
  })

  it('names nothing for part of a bigger chord', () => {
    /* C, E, B: Cmaj7 without its G. A snapshot shows what is sounding, so it
     * must not name a note nobody is playing. */
    expect(chordNameOf([48, 52, 59])).toBeNull()
  })
})
