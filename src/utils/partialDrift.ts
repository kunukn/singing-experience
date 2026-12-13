/*
 * Finding a second voice hidden in the first one's harmonic series: the
 * octave (and twelfth, and double octave) the spectrum cannot hear.
 *
 * When one voice sings C3 and another C4, every partial of the C4 lands on an
 * even partial of the C3, so the spectrum's sieve explains the whole pair as a
 * single C3 (toneDetection.ts, limit 2). The levels give little away: a vowel's
 * formants raise and lower single partials by more than a second voice adds.
 * Measured on sung-vowel test tones, a solo A4 raised its even partials as much
 * as a C3 + C4 duet did.
 *
 * Frequencies do give it away. One voice is one vibrating source, so all its
 * partials move together and stay at exact multiples of the fundamental,
 * vibrato and all. Two singers never match each other exactly: each has their
 * own tuning and vibrato. So in a duet the shared partials (every 2nd for an
 * octave, every 3rd for a twelfth) are a blend of two sources and drift off
 * the exact multiples, while the others stay put. Measured on the test tones,
 * a solo's even partials sit within 0.1¢ of where its odd ones predict;
 * an octave duet's drift by 10¢ on average.
 *
 * Nothing here can find an upper voice in perfect unison tuning with no
 * vibrato: then the two really are one waveform.
 */

/* The intervals looked for, as multiples of the lower voice: an octave, a
 * twelfth, a double octave. Higher ones leave too few shared partials below
 * MAX_PARTIAL_HZ to measure. */
const MULTIPLES = [2, 3, 4] as const

/* Partials measured up to here. Above it a voice's partials are weak and
 * close to the noise. */
const MAX_PARTIAL_HZ = 3000

/* A partial must stand this far above the spectrum's noise floor to be
 * measured. A noise peak's position is random, and would add drift to both
 * groups at random. */
const MIN_PARTIAL_ABOVE_FLOOR_DB = 20

/* How far either side of k·f0 to look for partial k: 4%, about 2/3 of a
 * semitone, never tighter than 1.5 bins (the low partials are only a few bins
 * apart) and never past 40% of the way to the next partial. */
const PARTIAL_SEARCH_RATIO = 0.04
const MIN_SEARCH_BINS = 1.5
const MAX_SEARCH_FRACTION_OF_F0 = 0.4

/* Each group needs this many partials, or the average is one partial's
 * noise. */
const MIN_PARTIALS_PER_GROUP = 2

export type SeriesDrift = {
  /* Which multiple of the fundamental the hidden voice would sit at */
  multiple: number
  /* Cents: average drift of the shared partials minus that of the others */
  driftCents: number
  /* Where the shared partials put the hidden voice */
  frequency: number
}

type Partial = { harmonic: number; frequency: number }

/* Hz — the band the noise floor is taken over: the Tone Detector's range, a
 * quarter-tone below C2 to ~C7, where a voice's partials live. */
const NOISE_FLOOR_MIN_HZ = 63.5
const NOISE_FLOOR_MAX_HZ = 2100

/*
 * The level most of the spectrum sits at — room tone, breath, preamp hiss.
 *
 * Median rather than mean: a handful of loud tonal peaks would drag a mean
 * upward, while the median describes the bulk of the bins, which is exactly the
 * floor a lone peak has to stand out from.
 */
export function estimateNoiseFloorDb(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
): number {
  const binWidth = sampleRate / fftSize
  const minBin = Math.max(2, Math.ceil(NOISE_FLOOR_MIN_HZ / binWidth))
  const maxBin = Math.min(
    Math.floor(NOISE_FLOOR_MAX_HZ / binWidth),
    spectrum.length - 2,
  )
  if (maxBin <= minBin) return -Infinity

  const levels = Array.from(spectrum.slice(minBin, maxBin + 1)).sort(
    (a, b) => a - b,
  )

  return levels[Math.floor(levels.length / 2)]
}

/* The strongest local maximum within searchHz of targetHz, at sub-bin
 * precision (a parabola through its bin and its neighbours, as findPeaks). */
function findPartial(
  spectrum: Float32Array,
  binWidth: number,
  targetHz: number,
  searchHz: number,
  minLevelDb: number,
): number | null {
  const first = Math.max(2, Math.floor((targetHz - searchHz) / binWidth))
  const last = Math.min(
    spectrum.length - 2,
    Math.ceil((targetHz + searchHz) / binWidth),
  )

  let bestBin = -1
  for (let bin = first; bin <= last; bin++) {
    const level = spectrum[bin]
    if (level < minLevelDb) continue
    if (level <= spectrum[bin - 1] || level < spectrum[bin + 1]) continue
    if (bestBin < 0 || level > spectrum[bestBin]) bestBin = bin
  }
  if (bestBin < 0) return null

  const left = spectrum[bestBin - 1]
  const centre = spectrum[bestBin]
  const right = spectrum[bestBin + 1]
  const curvature = 2 * centre - left - right
  const offset = curvature === 0 ? 0 : (0.5 * (right - left)) / curvature

  return (bestBin + offset) * binWidth
}

/*
 * For each multiple in MULTIPLES, how much more the partials it shares with a
 * voice at that multiple drift than the partials only the fundamental's own
 * voice has. Near 0 for one voice; clearly positive when a second voice sits
 * at that multiple. Empty when the series is too thin to say.
 */
export function measureSeriesDrift(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
  fundamentalHz: number,
  noiseFloorDb: number,
): SeriesDrift[] {
  const binWidth = sampleRate / fftSize
  const minLevelDb = noiseFloorDb + MIN_PARTIAL_ABOVE_FLOOR_DB
  const partials: Partial[] = []

  for (
    let harmonic = 1;
    harmonic * fundamentalHz <= MAX_PARTIAL_HZ;
    harmonic++
  ) {
    const targetHz = harmonic * fundamentalHz
    const searchHz = Math.min(
      Math.max(targetHz * PARTIAL_SEARCH_RATIO, MIN_SEARCH_BINS * binWidth),
      fundamentalHz * MAX_SEARCH_FRACTION_OF_F0,
    )
    const frequency = findPartial(
      spectrum,
      binWidth,
      targetHz,
      searchHz,
      minLevelDb,
    )
    if (frequency !== null) partials.push({ harmonic, frequency })
  }

  const drifts: SeriesDrift[] = []

  for (const multiple of MULTIPLES) {
    /* A partial a larger multiple also owns says nothing about this one:
     * every 4th partial is even too, so with an octave it would count the
     * double octave's partials, and C3 + C5 read as C3 + C4. Only 2·odd
     * partials (2, 6, 10 …) tell an octave from a double octave. */
    const larger = MULTIPLES.filter((m) => m > multiple && m % multiple === 0)
    const isOwnShared = (harmonic: number) =>
      harmonic % multiple === 0 && larger.every((m) => harmonic % m !== 0)
    /* A high voice has too few of those below MAX_PARTIAL_HZ (a C5 has one
     * 2·odd partial, its 2nd). Then take every shared partial, as before:
     * its double octave is out of range anyway, and an unmeasurable series
     * lets the Voices tab's band split add the solo's own 2nd partial as a
     * voice. Counted from where partials can be, not from those loud enough
     * this frame: a quiet 2·odd partial in a low voice must not let a
     * twelfth's 6th and 12th partials into the octave test. */
    let ownSlots = 0
    for (
      let harmonic = 1;
      harmonic * fundamentalHz <= MAX_PARTIAL_HZ;
      harmonic++
    ) {
      if (isOwnShared(harmonic)) ownSlots++
    }
    const shared = partials.filter((p) =>
      ownSlots >= MIN_PARTIALS_PER_GROUP
        ? isOwnShared(p.harmonic)
        : p.harmonic % multiple === 0,
    )
    const own = partials.filter((p) => p.harmonic % multiple !== 0)
    if (
      shared.length < MIN_PARTIALS_PER_GROUP ||
      own.length < MIN_PARTIALS_PER_GROUP
    )
      continue

    /* The lower voice's true fundamental, from the partials only it has —
     * least squares through the origin, so high partials, whose position is
     * most precise in cents, weigh most. */
    const fundamental =
      own.reduce((sum, p) => sum + p.harmonic * p.frequency, 0) /
      own.reduce((sum, p) => sum + p.harmonic * p.harmonic, 0)
    const meanDrift = (group: Partial[]) =>
      group.reduce(
        (sum, p) =>
          sum +
          Math.abs(1200 * Math.log2(p.frequency / (p.harmonic * fundamental))),
        0,
      ) / group.length

    /* The hidden voice's own fundamental, from the shared partials: partial
     * k·multiple is its partial k. */
    const frequency =
      shared.reduce(
        (sum, p) => sum + (p.harmonic / multiple) * p.frequency,
        0,
      ) / shared.reduce((sum, p) => sum + (p.harmonic / multiple) ** 2, 0)

    drifts.push({
      multiple,
      driftCents: meanDrift(shared) - meanDrift(own),
      frequency,
    })
  }

  return drifts
}

/* The first odd multiples of pitch/2 looked at (1, 3, 5 … 11), and how many
 * must be there. Only a voice an octave below has partials there: they are
 * never multiples of the pitch itself. A fifth above that voice fills every
 * third slot (3, 9 …), 2 of 6. Measured through the room on real singers,
 * a lane reading its own voice found 0–2 in every reading, and a lane reading
 * C4 over a sung C3 found 3–4 in most. */
const OCTAVE_BELOW_SLOTS = 6
const MIN_OCTAVE_BELOW_FOUND = 3

/* How many of the OCTAVE_BELOW_SLOTS odd multiples of pitchHz/2 hold a
 * partial: the evidence for a voice an octave below pitchHz. */
function countOctaveBelowPartials(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
  pitchHz: number,
  noiseFloorDb: number,
): number {
  const binWidth = sampleRate / fftSize
  const belowHz = pitchHz / 2
  const minLevelDb = noiseFloorDb + MIN_PARTIAL_ABOVE_FLOOR_DB
  let found = 0

  for (let slot = 0; slot < OCTAVE_BELOW_SLOTS; slot++) {
    const targetHz = (2 * slot + 1) * belowHz
    if (targetHz > MAX_PARTIAL_HZ) break
    const searchHz = Math.min(
      Math.max(targetHz * PARTIAL_SEARCH_RATIO, MIN_SEARCH_BINS * binWidth),
      belowHz * MAX_SEARCH_FRACTION_OF_F0,
    )
    if (findPartial(spectrum, binWidth, targetHz, searchHz, minLevelDb)) {
      found++
    }
  }

  return found
}

/*
 * Whether a voice sings an octave below pitchHz. In Two singers the low
 * lane can lock onto the upper voice of an octave: with the split resting on
 * C4, a C3 + C4 duet's low band holds a faint C3 and a lot of C4 (the upper
 * voice, and the lower voice's 2nd partial), and the pitch detector reads C4.
 */
export function hasVoiceOctaveBelow(
  spectrum: Float32Array,
  sampleRate: number,
  fftSize: number,
  pitchHz: number,
  noiseFloorDb: number,
): boolean {
  return (
    countOctaveBelowPartials(
      spectrum,
      sampleRate,
      fftSize,
      pitchHz,
      noiseFloorDb,
    ) >= MIN_OCTAVE_BELOW_FOUND
  )
}

/*
 * Cents of smoothed drift that switch a hidden voice on, and below which it
 * goes off again. One frame's drift is noisy: as two vibratos pass through
 * the same pitch the blend briefly sits on the exact multiple. Measured on
 * the test tones, solos stay under 0.5¢ and octave duets average 10¢.
 */
const DRIFT_ON_CENTS = 4
const DRIFT_OFF_CENTS = 2

/* ms — time constant of the smoothing. Long enough to ride out the moments
 * the two vibratos cross, short enough to follow a new note. */
const DRIFT_SMOOTHING_MS = 250

/* Frames in the median taken before the smoothing (~80 ms at 60 fps). One
 * frame's drift can spike: through a room, a solo straight-tone C3 read 16.7¢
 * and 14.4¢ in single frames among frames near 0, and the smoothing alone
 * let a cluster of them through as a phantom C5. A duet drifts frame after
 * frame, so its median stays up. */
const DRIFT_MEDIAN_FRAMES = 5

/* Semitones the fundamental may move before the smoothing starts over: a new
 * note is a new pair. */
const NEW_NOTE_SEMITONES = 0.7

export type SeriesReading = {
  /* The hidden voice, or null */
  voiceHz: number | null
  /* Whether this frame's series had enough partials to measure. When it did
   * and found no hidden voice, there is none: see mergeDuetTones. */
  isMeasurable: boolean
}

/*
 * Frame-to-frame state over measureSeriesDrift: smooths each multiple's
 * drift and reports the hidden voice's frequency while one is present.
 */
export function createSeriesVoiceTracker() {
  const smoothed = new Map<number, number>()
  const recent = new Map<number, number[]>()
  let previousFundamentalHz: number | null = null
  let previousTimestamp: number | null = null
  let activeMultiple: number | null = null

  function reset() {
    smoothed.clear()
    recent.clear()
    previousFundamentalHz = null
    activeMultiple = null
  }

  /* One frame. fundamentalHz is the tone the drifts were measured against,
   * or null with no tone; returns the hidden voice's Hz, or null. */
  function update(
    fundamentalHz: number | null,
    drifts: readonly SeriesDrift[],
    now: number,
  ): number | null {
    const elapsedMs = previousTimestamp === null ? 0 : now - previousTimestamp
    previousTimestamp = now

    if (fundamentalHz === null) {
      reset()
      return null
    }
    if (
      previousFundamentalHz !== null &&
      Math.abs(12 * Math.log2(fundamentalHz / previousFundamentalHz)) >
        NEW_NOTE_SEMITONES
    ) {
      reset()
    }
    previousFundamentalHz = fundamentalHz

    /* Frame-rate independent, like stepCrossover */
    const weight = 1 - Math.exp(-elapsedMs / DRIFT_SMOOTHING_MS)
    for (const multiple of MULTIPLES) {
      const drift = drifts.find((d) => d.multiple === multiple)
      /* A frame too thin to measure counts as no drift */
      const frames = recent.get(multiple) ?? []
      frames.push(drift ? Math.max(0, drift.driftCents) : 0)
      if (frames.length > DRIFT_MEDIAN_FRAMES) frames.shift()
      recent.set(multiple, frames)
      const value = [...frames].sort((a, b) => a - b)[
        Math.floor(frames.length / 2)
      ]
      const previous = smoothed.get(multiple)
      smoothed.set(
        multiple,
        previous === undefined
          ? value * weight
          : previous + (value - previous) * weight,
      )
    }

    /* A drifting octave drifts the 4th partials too, so the double octave
     * only counts while the octave (its divisor) does not drift. The reverse
     * can't happen: a double octave leaves the 2·odd partials alone. */
    const isOn = (multiple: number) =>
      (smoothed.get(multiple) ?? 0) >= DRIFT_ON_CENTS
    const isExplainedBySmaller = (multiple: number) =>
      MULTIPLES.some(
        (divisor) =>
          divisor < multiple && multiple % divisor === 0 && isOn(divisor),
      )

    if (
      activeMultiple !== null &&
      ((smoothed.get(activeMultiple) ?? 0) < DRIFT_OFF_CENTS ||
        isExplainedBySmaller(activeMultiple))
    ) {
      activeMultiple = null
    }
    if (activeMultiple === null) {
      let best: number | null = null
      for (const multiple of MULTIPLES) {
        if (!isOn(multiple) || isExplainedBySmaller(multiple)) continue
        if (
          best === null ||
          (smoothed.get(multiple) ?? 0) > (smoothed.get(best) ?? 0)
        )
          best = multiple
      }
      activeMultiple = best
    }
    if (activeMultiple === null) return null

    const drift = drifts.find((d) => d.multiple === activeMultiple)

    return drift ? drift.frequency : fundamentalHz * activeMultiple
  }

  /* update, measured straight from an analyser's dB spectrum */
  function read(
    spectrum: Float32Array,
    sampleRate: number,
    fftSize: number,
    fundamentalHz: number | null,
    now: number,
  ): SeriesReading {
    const drifts =
      fundamentalHz === null
        ? []
        : measureSeriesDrift(
            spectrum,
            sampleRate,
            fftSize,
            fundamentalHz,
            estimateNoiseFloorDb(spectrum, sampleRate, fftSize),
          )

    return {
      voiceHz: update(fundamentalHz, drifts, now),
      isMeasurable: drifts.length > 0,
    }
  }

  return { update, read, reset }
}
