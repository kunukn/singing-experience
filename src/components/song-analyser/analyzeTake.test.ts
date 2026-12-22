import { describe, expect, test } from 'vitest'

import { midiToFrequency } from '@/utils/noteUtils'

import { analyzeTake, findSinging } from './analyzeTake'
import { ANALYSIS_SAMPLE_RATE } from './pitchTrack'
import { createSyntheticTake, type SyntheticPresetName } from './syntheticTake'

const cache = new Map<SyntheticPresetName, ReturnType<typeof analyzeTake>>()

function analyzePreset(name: SyntheticPresetName) {
  const existing = cache.get(name)
  if (existing) return existing

  const analysis = analyzeTake(createSyntheticTake(name))
  cache.set(name, analysis)

  return analysis
}

const SCALE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72]

describe('analyzeTake - notes', () => {
  test('finds every note of a clean scale at the right time', async () => {
    const { notes, key } = await analyzePreset('steadyScale')

    expect(notes).toHaveLength(28)
    expect(notes.slice(0, 8).map((note) => note.midi)).toEqual(SCALE_MIDIS)
    /* Second note starts one 700 ms tone plus an 80 ms gap in. */
    expect(Math.abs(notes[1].startMs - 780)).toBeLessThanOrEqual(30)
    expect(key?.pitchClasses.has(0)).toBe(true)
    expect(key?.pitchClasses.has(1)).toBe(false)
    expect(key?.pitchClasses.size).toBe(7)
  })

  test('lists notes used from highest to lowest', async () => {
    const { notesUsed } = await analyzePreset('steadyScale')
    const midis = notesUsed.map((use) => use.midi)

    expect(midis).toEqual(midis.toSorted((a, b) => b - a))
  })

  test('folds brief octave glitches back into the note', async () => {
    const { notes } = await analyzePreset('octaveGlitches')

    expect(notes).toHaveLength(28)
    expect(notes.slice(0, 8).map((note) => note.midi)).toEqual(SCALE_MIDIS)
  })

  test('does not split notes with centred vibrato and reads them as tuned', async () => {
    const { notes, tuning } = await analyzePreset('vibrato')

    expect(notes).toHaveLength(14)
    expect(notes[0].vibrato?.rateHz).toBeCloseTo(5.5, 0)
    /* Not half a semitone off */
    expect(Math.abs(tuning.offsetCents)).toBeLessThanOrEqual(5)
  })

  test('reads the right notes through off-centre vibrato', async () => {
    const { notes, key, tuning } = await analyzePreset('wideVibratoOffCenter')

    expect(notes).toHaveLength(14)
    expect(notes.slice(0, 8).map((note) => note.midi)).toEqual(SCALE_MIDIS)
    expect(key?.pitchClasses.has(1)).toBe(false)
    expect(Math.abs(tuning.offsetCents - 25)).toBeLessThanOrEqual(5)
  })

  test('folds a slide into the note it was heading for', async () => {
    const { notes, key } = await analyzePreset('portamento')

    expect(notes.slice(0, 8).map((note) => note.midi)).toEqual(SCALE_MIDIS)
    expect(notes).toHaveLength(28)
    expect(notes.filter((note) => note.hasSlideIn).length).toBeGreaterThan(20)
    expect(key?.pitchClasses.has(1)).toBe(false)
  })

  test('counts clean starts relative to the singer, not to A=440', async () => {
    const flat = await analyzePreset('flatTuning')
    const slides = await analyzePreset('portamento')

    expect(flat.rating!.cleanStartShare).toBeGreaterThan(0.9)
    expect(slides.rating!.cleanStartShare).toBeLessThan(0.3)
  })
})

describe('analyzeTake - tuning', () => {
  test('reads a flat singer as flat without marking the notes wrong', async () => {
    const flat = await analyzePreset('flatTuning')
    const clean = await analyzePreset('steadyScale')

    expect(Math.abs(flat.tuning.offsetCents + 35)).toBeLessThanOrEqual(3)
    expect(flat.notes.slice(0, 8).map((note) => note.midi)).toEqual(SCALE_MIDIS)
    expect(flat.rating!.centring).toBeCloseTo(clean.rating!.centring, 1)
  })

  test('tracks drift without doubling notes at the semitone crossing', async () => {
    const { notes, tuning } = await analyzePreset('drift')

    expect(notes).toHaveLength(60)
    expect(tuning.driftCents).toBeLessThan(-30)
    expect(tuning.driftCents).toBeGreaterThan(-60)
  })
})

describe('analyzeTake - profile', () => {
  test('recognises one repeated note as monotonic', async () => {
    const { profile, key } = await analyzePreset('monotone')

    expect(profile?.words).toContain('monotonic')
    expect(key).toBeNull()
  })

  test('does not call one held note romantic, vibrato or not', async () => {
    const { profile } = await analyzePreset('heldVibratoNote')

    expect(profile?.words).toContain('monotonic')
    expect(profile?.words).not.toContain('romantic')
  })

  test('reads short detached notes as fast and choppy', async () => {
    const { notes, profile } = await analyzePreset('staccato')
    const axis = (key: string) =>
      profile!.axes.find((item) => item.key === key)!.value

    expect(notes.length).toBeGreaterThan(90)
    expect(axis('tempo')).toBeGreaterThan(0.6)
    expect(axis('choppy')).toBeGreaterThan(0.3)
  })

  test('reads a melody with range as melodic', async () => {
    const { profile } = await analyzePreset('steadyScale')

    expect(profile?.words).toContain('melodic')
  })

  test('reads held loud and soft notes as dramatic', async () => {
    const { profile } = await analyzePreset('dramaticBallad')

    expect(profile?.words).toContain('dramatic')
  })

  test('reads quick unpitched syllables as rap-like', async () => {
    const { profile } = await analyzePreset('speechLike')

    expect(profile?.words).toContain('rapLike')
  })

  test('hides the dynamics reading when auto gain was on', async () => {
    const analysis = await analyzeTake(createSyntheticTake('steadyScale'), {
      hasAutoGain: true,
    })

    expect(analysis.profile?.axes.map((axis) => axis.key)).not.toContain(
      'dramatic',
    )
  })
})

describe('analyzeTake - rating', () => {
  test('scores clean singing highly', async () => {
    const { rating } = await analyzePreset('steadyScale')

    expect(rating!.overall).toBeGreaterThan(0.9)
    expect(rating!.level).toBe('pitchPerfect')
  })

  test('does not reward vibrato absence or punish its presence', async () => {
    const { rating } = await analyzePreset('vibrato')

    expect(rating!.steadiness).toBeGreaterThan(0.8)
    expect(rating!.vibratoShare).toBeGreaterThan(0.8)
  })

  test('scores random pitches close to zero for centring', async () => {
    const { rating } = await analyzePreset('offKey')

    expect(rating!.centring).toBeLessThan(0.3)
  })

  test.each<SyntheticPresetName>(['tooShort', 'silence'])(
    'gives no rating to %s',
    async (name) => {
      const { rating } = await analyzePreset(name)

      expect(rating).toBeNull()
    },
  )
})

describe('analyzeTake - quality', () => {
  test('warns about clipping', async () => {
    const { quality } = await analyzePreset('clipped')

    expect(quality.isClipped).toBe(true)
  })

  test('warns about a very quiet take', async () => {
    const { quality } = await analyzePreset('tooQuiet')

    expect(quality.isTooQuiet).toBe(true)
  })

  test('finds the same notes when the mic is quiet', async () => {
    const take = createSyntheticTake('steadyScale')
    /* An iPad's raw mic records a voice at about -50 dB */
    const quietTake = { ...take, samples: take.samples.map((s) => s * 0.01) }

    const normal = await analyzeTake(take)
    const quiet = await analyzeTake(quietTake)

    expect(quiet.notes.length).toBeGreaterThan(0)
    expect(quiet.notes.map((note) => note.midi)).toEqual(
      normal.notes.map((note) => note.midi),
    )
  })

  test('finds no notes in silence', async () => {
    const { notes, notesUsed, key } = await analyzePreset('silence')

    expect(notes).toEqual([])
    expect(notesUsed).toEqual([])
    expect(key).toBeNull()
  })

  test('stops when cancelled', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      analyzeTake(createSyntheticTake('tooShort'), {
        signal: controller.signal,
      }),
    ).rejects.toThrow()
  })
})

describe('findSinging', () => {
  /* The whole point next to analyzeTake, which reads this take as in tune */
  test('keeps how far a singer is from concert pitch', async () => {
    const source = createSyntheticTake('flatTuning')
    const { notes: tuned, tuning } = await analyzePreset('flatTuning')
    const { notes, pitchLine } = await findSinging(source)

    expect(tuning.offsetCents).toBeLessThan(-20)
    expect(notes).toHaveLength(tuned.length)
    /* The line runs through its notes */
    const middleMs = (notes[0].startMs + notes[0].endMs) / 2
    const middle = Math.round((middleMs - pitchLine.startMs) / pitchLine.hopMs)
    expect(pitchLine.midi[middle]).toBeCloseTo(notes[0].midi, 1)
    for (const [index, note] of notes.entries()) {
      const centsOff = (note.midi - tuned[index].midi) * 100
      expect(Math.abs(centsOff - tuning.offsetCents)).toBeLessThan(10)
    }
  })

  /* A steady A3, the sound in question, and A3 again, with silence between */
  const TONE_MS = 600
  const PAUSE_MS = 300
  const MIDDLE_MS = TONE_MS + PAUSE_MS
  const A3 = 57

  function singBetween({ slideSemitones = 0, breath = 0, level = 1 }) {
    const samples: number[] = []
    let phase = 0
    let seed = 1
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647

      return (seed / 2_147_483_647) * 2 - 1
    }

    for (const isMiddle of [false, true, false]) {
      const count = (TONE_MS / 1000) * ANALYSIS_SAMPLE_RATE
      for (let i = 0; i < count; i++) {
        const slid = isMiddle ? (slideSemitones * i) / count : 0
        phase +=
          (2 * Math.PI * midiToFrequency(A3 + slid)) / ANALYSIS_SAMPLE_RATE
        const voice = 0.3 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase))
        samples.push(isMiddle ? level * (voice + breath * random()) : voice)
      }
      for (let i = 0; i < (PAUSE_MS / 1000) * ANALYSIS_SAMPLE_RATE; i++) {
        samples.push(0.0005 * random())
      }
    }

    return findSinging({
      samples: Float32Array.from(samples),
      sampleRate: ANALYSIS_SAMPLE_RATE,
    })
  }

  test('should keep a slide, from the pitch it leaves to where it ends', async () => {
    const { notes, slides, unclear } = await singBetween({ slideSemitones: 3 })

    expect(notes).toHaveLength(2)
    expect(unclear).toEqual([])
    expect(slides[0].midi).toBeCloseTo(A3, 0)
    expect(slides.at(-1)!.endMidi).toBeCloseTo(A3 + 3, 0)
    expect(slides.every(({ midi, endMidi }) => endMidi > midi)).toBe(true)
    expect(slides[0].startMs).toBeGreaterThan(MIDDLE_MS - 50)
    expect(slides.at(-1)!.endMs).toBeLessThan(MIDDLE_MS + TONE_MS + 50)
  })

  test('should follow the voice through a slide, and stop in silence', async () => {
    const { pitchLine } = await singBetween({ slideSemitones: 3 })
    const pitchAt = (ms: number) =>
      pitchLine.midi[Math.round((ms - pitchLine.startMs) / pitchLine.hopMs)]

    expect(pitchAt(TONE_MS / 2)).toBeCloseTo(A3, 1)
    expect(pitchAt(TONE_MS + PAUSE_MS / 2)).toBeNaN()
    /* A third and two thirds of the way up */
    expect(pitchAt(MIDDLE_MS + TONE_MS / 3)).toBeCloseTo(A3 + 1, 0)
    expect(pitchAt(MIDDLE_MS + (TONE_MS * 2) / 3)).toBeCloseTo(A3 + 2, 0)
  })

  test('should say where there is sound with no clear pitch', async () => {
    const { notes, unclear } = await singBetween({ breath: 0.8 })

    expect(notes).toHaveLength(2)
    expect(unclear).toHaveLength(1)
    /* Beside the notes around it */
    expect(unclear[0].midi).toBeCloseTo(A3, 0)
    expect(unclear[0].startMs).toBeGreaterThan(MIDDLE_MS - 50)
    expect(unclear[0].endMs).toBeLessThan(MIDDLE_MS + TONE_MS + 50)
  })

  test('should leave silence empty', async () => {
    const { notes, slides, unclear } = await singBetween({ level: 0 })

    expect(notes).toHaveLength(2)
    expect([...slides, ...unclear]).toEqual([])
  })
})
