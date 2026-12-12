import {
  BAND_FILTER_STAGES,
  BAND_SILENCE_RMS,
  CROSSOVER_GLIDE_MS,
  isPitchInBand,
  restCrossoverMidi,
  rootMeanSquare,
  shouldShowHighLane,
} from '@/utils/duetBandSplit'
import { frequencyToMidi, midiToFrequency } from '@/utils/noteUtils'
import { PitchDetector } from 'pitchy'
import type { BandSplitReading } from './duetMerge'

/*
 * The Two singers band split, built on the Tone Detector's own audio source
 * so both detectors share one microphone and one AudioContext.
 *
 * Same rules as @/composables/useDuetPitchDetection, through the same pure
 * helpers in @/utils/duetBandSplit: band membership and the energy gate
 * against a solo voice's harmonics. Not that composable
 * itself, which owns its mic, its permission flow and a piano's deaf period,
 * and is shared by three features. The per-lane smoothing, jump gate and onset
 * debounce are left out on purpose: the readings feed mergeDuetTones, whose
 * output goes through the Tone Detector's own tracks and onset window.
 */

/* Mirrors useDuetPitchDetection.ts — ~43 ms at 48 kHz, the time-domain
 * window pitchy needs for voices down to C2. */
const LANE_FFT_SIZE = 2048

/* Mirrors useDuetPitchDetection.ts — practical singing range, ~B1 to ~F#6. */
const MIN_FREQUENCY = 60
const MAX_FREQUENCY = 1500

/*
 * The range the split rests in the middle of. The Tone Detector has no voice
 * range setting, so this is a man's low C to a woman's high C (C2–C6, MIDI
 * 36–84), which puts the rest point on C4, as the Men & Women range does in
 * Two singers. Pitches more than two semitones outside it are dropped as
 * artefacts, as there.
 */
const RANGE_MIDI_MIN = 36
const RANGE_MIDI_MAX = 84
const RANGE_SLACK_SEMITONES = 2
const REST_MIDI = restCrossoverMidi(RANGE_MIDI_MIN, RANGE_MIDI_MAX)
const RANGE_MIN_HZ = midiToFrequency(RANGE_MIDI_MIN - RANGE_SLACK_SEMITONES)
const RANGE_MAX_HZ = midiToFrequency(RANGE_MIDI_MAX + RANGE_SLACK_SEMITONES)

/* Mirrors useDuetPitchDetection.ts — retune the filters only once the split
 * has moved 5¢, so a held split costs no AudioParam writes. */
const CROSSOVER_RETUNE_SEMITONES = 0.05

/*
 * Where the split sits above the spectrum's lowest tone: half an octave.
 *
 * Two singers moves its split only once both lanes already hear a voice, so a
 * pair the resting split can't hear stays unheard. With C3 + C4 against a
 * split resting on C4, the upper voice sits on the split itself and the high
 * lane never locks. Here the spectrum already knows the lower voice, and the
 * voice the band split exists to find is at 2, 3 or 4 times it. Half an
 * octave up puts an octave pair 6 semitones either side of the split, the
 * case the filters separate best, and higher multiples further still.
 */
const SPLIT_ABOVE_LOWEST_TONE_SEMITONES = 6

type Band = 'low' | 'high'

type Lane = {
  analyser: AnalyserNode
  detector: PitchDetector<Float32Array<ArrayBuffer>>
  buffer: Float32Array<ArrayBuffer>
  filters: BiquadFilterNode[]
}

function createLane(
  context: AudioContext,
  source: AudioNode,
  band: Band,
  crossoverHz: number,
): Lane {
  const analyser = context.createAnalyser()
  analyser.fftSize = LANE_FFT_SIZE

  /* BAND_FILTER_STAGES biquads in series: one is -12 dB/oct, too gentle to
   * keep the other voice out of the band. */
  const filters: BiquadFilterNode[] = []
  let previous: AudioNode = source
  for (let stage = 0; stage < BAND_FILTER_STAGES; stage++) {
    const filter = context.createBiquadFilter()
    filter.type = band === 'low' ? 'lowpass' : 'highpass'
    filter.frequency.value = crossoverHz
    previous.connect(filter)
    previous = filter
    filters.push(filter)
  }
  previous.connect(analyser)

  return {
    analyser,
    detector: PitchDetector.forFloat32Array(LANE_FFT_SIZE),
    buffer: new Float32Array(LANE_FFT_SIZE),
    filters,
  }
}

export function createBandSplitLanes(context: AudioContext, source: AudioNode) {
  let crossoverMidi = REST_MIDI
  let tunedMidi = crossoverMidi
  let crossoverHz = midiToFrequency(tunedMidi)
  let previousTimestamp: number | null = null

  const low = createLane(context, source, 'low', crossoverHz)
  const high = createLane(context, source, 'high', crossoverHz)

  function readLane(lane: Lane, band: Band, clarityThreshold: number) {
    lane.analyser.getFloatTimeDomainData(lane.buffer)
    const rms = rootMeanSquare(lane.buffer)
    const [pitch, clarity] = lane.detector.findPitch(
      lane.buffer,
      context.sampleRate,
    )

    const isUsable =
      clarity >= clarityThreshold &&
      rms >= BAND_SILENCE_RMS &&
      pitch >= Math.max(MIN_FREQUENCY, RANGE_MIN_HZ) &&
      pitch <= Math.min(MAX_FREQUENCY, RANGE_MAX_HZ) &&
      /* The other voice bleeding through, rebuilt from its harmonics — see
       * isPitchInBand */
      isPitchInBand(pitch, crossoverHz, band)

    return { hz: isUsable ? pitch : null, rms }
  }

  function retune(midi: number) {
    tunedMidi = midi
    crossoverHz = midiToFrequency(midi)
    for (const filter of [...low.filters, ...high.filters]) {
      filter.frequency.value = crossoverHz
    }
  }

  /* One frame: both lanes' pitches after every gate, then one step of the
   * split toward half an octave above lowestToneHz. With no tone the split
   * holds where it is, so a breath doesn't send it away from the pair. */
  function read(
    clarityThreshold: number,
    now: number,
    lowestToneHz: number | null,
  ): BandSplitReading {
    const lowLane = readLane(low, 'low', clarityThreshold)
    const highLane = readLane(high, 'high', clarityThreshold)

    const highHz = shouldShowHighLane({
      highHz: highLane.hz,
      lowHz: lowLane.hz,
      highRms: highLane.rms,
      lowRms: lowLane.rms,
    })
      ? highLane.hz
      : null

    const elapsedMs = previousTimestamp === null ? 0 : now - previousTimestamp
    previousTimestamp = now
    if (lowestToneHz !== null) {
      const targetMidi =
        frequencyToMidi(lowestToneHz) + SPLIT_ABOVE_LOWEST_TONE_SEMITONES
      /* The same frame-rate-independent glide as stepCrossover, so one
       * misread frame barely moves the split */
      const glide = 1 - Math.exp(-elapsedMs / CROSSOVER_GLIDE_MS)
      crossoverMidi += (targetMidi - crossoverMidi) * glide
    }
    if (Math.abs(crossoverMidi - tunedMidi) >= CROSSOVER_RETUNE_SEMITONES) {
      retune(crossoverMidi)
    }

    return { lowHz: lowLane.hz, highHz }
  }

  return { read }
}
