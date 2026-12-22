import type { TakeSource } from '@/components/song-analyser/pitchTrack'

import { createImpulseResponse } from './impulseResponse'
import {
  createRecordSurface,
  RECORD_TURN_SECONDS,
  skipGroove,
} from './recordSurface'
import {
  byAmount,
  type EffectSettings,
  LISTENER_SIDE_EFFECTS,
  type Room,
  type Tone,
  type VoiceEffect,
} from './voiceEffects'

/* -1 dBFS: a render louder than this is turned down so it can't clip. Quieter
 * ones are left alone: the singer's own level is part of the take. */
const PEAK_LIMIT = 0.89
/* An echo or hall rings on after the last note; longer tails are cut here. */
const MAX_TAIL_SECONDS = 4
/* -60 dB, where an echo counts as gone */
const SILENT_AMPLITUDE = 0.001

/*
 * One effect as a chain of native Web Audio nodes from `input` to `output`.
 * The same chain would run live in an AudioContext; here it runs in an
 * OfflineAudioContext, which renders as fast as the CPU allows.
 */
type EffectGraph = {
  tailSeconds: number
  connect: (
    context: BaseAudioContext,
    input: AudioNode,
    output: AudioNode,
  ) => void
}

function createGain(context: BaseAudioContext, gain: number): GainNode {
  const node = context.createGain()
  node.gain.value = gain

  return node
}

/* A sine that moves `parameter` up and down by `depth` around its value */
function wobble(
  context: BaseAudioContext,
  parameter: AudioParam,
  frequency: number,
  depth: number,
) {
  const oscillator = context.createOscillator()
  oscillator.frequency.value = frequency
  const depthGain = createGain(context, depth)
  oscillator.connect(depthGain).connect(parameter)
  oscillator.start(0)
}

/* Karaoke echo: each repeat comes back a bit quieter. */
function echoGraph(amount: number): EffectGraph {
  const delaySeconds = 0.32 // a slap-back a little slower than a beat
  const feedback = byAmount(amount, 0.25, 0.6)
  const wetLevel = byAmount(amount, 0.25, 0.6)
  /* How many repeats until the echo is silent */
  const repeats = Math.log(SILENT_AMPLITUDE) / Math.log(feedback)

  return {
    tailSeconds: Math.min(MAX_TAIL_SECONDS, repeats * delaySeconds),
    connect(context, input, output) {
      const delay = context.createDelay(1)
      delay.delayTime.value = delaySeconds
      const feedbackGain = createGain(context, feedback)
      input.connect(output)
      input.connect(delay)
      delay.connect(feedbackGain).connect(delay)
      delay.connect(createGain(context, wetLevel)).connect(output)
    },
  }
}

/* A room that rings for `seconds`, from a made-up impulse response */
function createReverb(
  context: BaseAudioContext,
  seconds: number,
): ConvolverNode {
  const convolver = context.createConvolver()
  const impulseSamples = createImpulseResponse(context.sampleRate, seconds)
  const impulseBuffer = context.createBuffer(
    1,
    impulseSamples.length,
    context.sampleRate,
  )
  impulseBuffer.copyToChannel(impulseSamples, 0)
  /* Scales the impulse so the room is about as loud as the voice */
  convolver.normalize = true
  convolver.buffer = impulseBuffer

  return convolver
}

function createFilter(
  context: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  { gain = 0, q = 1 } = {},
): BiquadFilterNode {
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.gain.value = gain
  filter.Q.value = q

  return filter
}

/* A big room. */
function hallGraph(amount: number): EffectGraph {
  const seconds = byAmount(amount, 1, MAX_TAIL_SECONDS)
  const wetLevel = byAmount(amount, 0.2, 0.6)

  return {
    tailSeconds: seconds,
    connect(context, input, output) {
      input.connect(createGain(context, 1 - wetLevel / 2)).connect(output)
      input
        .connect(createReverb(context, seconds))
        .connect(createGain(context, wetLevel))
        .connect(output)
    },
  }
}

/* Singing in the shower: a small tiled room, short and bright. */
function showerGraph(amount: number): EffectGraph {
  const seconds = byAmount(amount, 0.4, 1.2)
  const wetLevel = byAmount(amount, 0.25, 0.6)

  return {
    tailSeconds: seconds,
    connect(context, input, output) {
      /* Tiles bounce the highs back: +6 dB above 3 kHz on the room only */
      const tiles = createFilter(context, 'highshelf', 3000, { gain: 6 })
      input.connect(createGain(context, 1 - wetLevel / 2)).connect(output)
      input
        .connect(createReverb(context, seconds))
        .connect(tiles)
        .connect(createGain(context, wetLevel))
        .connect(output)
    },
  }
}

/*
 * A take from a recording studio: the loud and quiet parts evened out, the
 * words brought forward, and a touch of room. The compressor turns the
 * result back up by itself (its "makeup gain"), so it isn't just quieter.
 */
function studioGraph(amount: number): EffectGraph {
  /* A small plate-like room, just enough to not sound dry */
  const roomSeconds = 0.8
  const wetLevel = byAmount(amount, 0.08, 0.2)

  return {
    tailSeconds: roomSeconds,
    connect(context, input, output) {
      const compressor = context.createDynamicsCompressor()
      /* dBFS where it starts to even out; lower evens out more */
      compressor.threshold.value = byAmount(amount, -18, -30)
      compressor.ratio.value = byAmount(amount, 3, 6)
      /* Fast enough to catch a loud word, slow enough to keep its start */
      compressor.attack.value = 0.005
      compressor.release.value = 0.15
      /* The 2–4 kHz "presence" range is where words are understood */
      const presence = createFilter(context, 'peaking', 3000, {
        gain: byAmount(amount, 2, 5),
      })
      const voice = input.connect(compressor).connect(presence)
      voice.connect(output)
      voice
        .connect(createReverb(context, roomSeconds))
        .connect(createGain(context, wetLevel))
        .connect(output)
    },
  }
}

/*
 * More singers: three copies a few ms late, each drifting in time at its own
 * slow speed, so each is slightly out of tune with the others like real
 * singers. Speeds don't divide into each other, so the voices never line up.
 */
function choirGraph(amount: number): EffectGraph {
  const voices = [
    { delaySeconds: 0.015, wobbleHz: 0.31 },
    { delaySeconds: 0.022, wobbleHz: 0.43 },
    { delaySeconds: 0.029, wobbleHz: 0.57 },
  ]
  const depthSeconds = byAmount(amount, 0.001, 0.004)
  const voiceLevel = byAmount(amount, 0.4, 0.9) / voices.length

  return {
    tailSeconds: 0.05,
    connect(context, input, output) {
      input.connect(output)
      for (const voice of voices) {
        const delay = context.createDelay(0.1)
        delay.delayTime.value = voice.delaySeconds
        wobble(context, delay.delayTime, voice.wobbleHz, depthSeconds)
        input
          .connect(delay)
          .connect(createGain(context, voiceLevel))
          .connect(output)
      }
    },
  }
}

/* tanh soft clip, scaled so ±1 still maps to ±1 */
function createSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
  const points = 1024
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1
    curve[i] = Math.tanh(drive * x) / Math.tanh(drive)
  }

  return curve
}

/* Straight-line clip: anything past ±1/drive is cut flat, a harsh buzz */
function createHardClipCurve(drive: number): Float32Array<ArrayBuffer> {
  const points = 1024
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1
    curve[i] = Math.max(-1, Math.min(1, drive * x))
  }

  return curve
}

/* A singer's own vibrato: the pitch swings a little, about 5.5 times a
 * second. A delay that keeps changing length moves the pitch up and down. */
function vibratoGraph(amount: number): EffectGraph {
  const delaySeconds = 0.005
  /* 0.2–1.2 ms at 5.5 Hz swings the pitch by about 0.1 to 0.7 semitone */
  const depthSeconds = byAmount(amount, 0.0002, 0.0012)

  return {
    tailSeconds: delaySeconds + depthSeconds,
    connect(context, input, output) {
      const delay = context.createDelay(0.05)
      delay.delayTime.value = delaySeconds
      wobble(context, delay.delayTime, 5.5, depthSeconds)
      input.connect(delay).connect(output)
    },
  }
}

/* The loudness pulses, like a guitar amp's tremolo. */
function tremoloGraph(amount: number): EffectGraph {
  /* How far the loudness dips: 1 goes all the way to silence */
  const depth = byAmount(amount, 0.3, 1)

  return {
    tailSeconds: 0,
    connect(context, input, output) {
      /* Swings between 1 and 1 - depth */
      const pulse = createGain(context, 1 - depth / 2)
      wobble(context, pulse.gain, byAmount(amount, 4, 7), depth / 2)
      input.connect(pulse).connect(output)
    },
  }
}

/*
 * Flanger, the "jet plane" whoosh: the voice plus a copy a few ms late, the
 * gap slowly sweeping, so the notches where the two cancel sweep with it.
 * Some of the copy is fed back in to make the notches sharper.
 */
function flangerGraph(amount: number): EffectGraph {
  /* A delay in a feedback loop can't be shorter than one render quantum,
   * 128 samples (2.7 ms at 48 kHz), so the sweep stays between 3 and 7 ms */
  const delaySeconds = 0.005
  const depthSeconds = 0.002
  /* One sweep every 4 seconds */
  const sweepHz = 0.25
  const feedback = byAmount(amount, 0.3, 0.7)

  return {
    tailSeconds: 0.05,
    connect(context, input, output) {
      const delay = context.createDelay(0.05)
      delay.delayTime.value = delaySeconds
      wobble(context, delay.delayTime, sweepHz, depthSeconds)
      input.connect(createGain(context, 0.7)).connect(output)
      input.connect(delay)
      delay.connect(createGain(context, feedback)).connect(delay)
      delay.connect(createGain(context, 0.7)).connect(output)
    },
  }
}

/* A shouted announcement: a narrow honk through a horn, buzzing hard. */
function megaphoneGraph(amount: number): EffectGraph {
  return {
    tailSeconds: 0,
    connect(context, input, output) {
      /* A horn's small speaker plays nothing below about 500 Hz or above
       * 4 kHz, and rings around 1.8 kHz */
      const lowCut = createFilter(context, 'highpass', 500, { q: 0.7 })
      const horn = createFilter(context, 'peaking', 1800, { gain: 8, q: 2 })
      const highCut = createFilter(context, 'lowpass', 4000, { q: 0.7 })
      const clip = context.createWaveShaper()
      clip.curve = createHardClipCurve(byAmount(amount, 4, 15))
      clip.oversample = '2x'
      /* The horn's ring and the clip add about 6 dB: turned back down so
       * the effect isn't just louder */
      const level = createGain(context, byAmount(amount, 0.4, 0.25))
      input
        .connect(lowCut)
        .connect(horn)
        .connect(highCut)
        .connect(clip)
        .connect(level)
        .connect(output)
    },
  }
}

/* A rock singer through an overdriven amp. */
function distortionGraph(amount: number): EffectGraph {
  return {
    tailSeconds: 0,
    connect(context, input, output) {
      /* Lows below 120 Hz turn to mud when driven this hard */
      const lowCut = createFilter(context, 'highpass', 120, { q: 0.7 })
      const drive = context.createWaveShaper()
      drive.curve = createSoftClipCurve(byAmount(amount, 5, 30))
      drive.oversample = '4x'
      /* Takes the fizz off the top, as a guitar speaker does */
      const speaker = createFilter(context, 'lowpass', 5000, { q: 0.7 })
      /* The drive pushes quiet parts far up: turned back down so the effect
       * isn't just louder */
      const level = createGain(context, byAmount(amount, 0.35, 0.2))
      input
        .connect(lowCut)
        .connect(drive)
        .connect(speaker)
        .connect(level)
        .connect(output)
    },
  }
}

/* The worn grooves of a record, turning for as long as the take plays */
function createRecordSurfaceSource(
  context: BaseAudioContext,
  amount: number,
): AudioBufferSourceNode {
  const samples = createRecordSurface(context.sampleRate, amount)
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.copyToChannel(samples, 0)
  const surface = context.createBufferSource()
  surface.buffer = buffer
  surface.loop = true
  surface.start(0)

  return surface
}

/*
 * An old record: thin and worn, crackling as it turns, with the pitch "wow"
 * of a record whose hole is a little off centre, so it swings once per turn.
 * The stuck needle of the strong levels is skipGroove, before this graph.
 */
function lofiGraph(amount: number): EffectGraph {
  const wowHz = 1 / RECORD_TURN_SECONDS
  const wowCents = byAmount(amount, 8, 30)
  /* A delay swinging by `depth` at `hz` bends the speed by up to 2π·hz·depth,
   * so a slower record needs a wider swing for the same cents */
  const wowDepthSeconds = (2 ** (wowCents / 1200) - 1) / (2 * Math.PI * wowHz)
  /* Just over the swing, as a delay can't go below 0 */
  const delaySeconds = wowDepthSeconds + 0.001

  return {
    tailSeconds: delaySeconds + wowDepthSeconds,
    connect(context, input, output) {
      const lowCut = createFilter(context, 'highpass', 300, { q: 0.7 })
      const highCut = createFilter(
        context,
        'lowpass',
        byAmount(amount, 3500, 2200),
        {
          q: 0.7,
        },
      )
      const warmth = context.createWaveShaper()
      warmth.curve = createSoftClipCurve(2)
      const wow = context.createDelay(0.05)
      wow.delayTime.value = delaySeconds
      wobble(context, wow.delayTime, wowHz, wowDepthSeconds)
      input
        .connect(lowCut)
        .connect(highCut)
        .connect(warmth)
        /* The soft clip lifts quiet parts about 2×: back to the voice's level */
        .connect(createGain(context, 0.5))
        .connect(wow)
        .connect(output)
      /* Kept thin like the voice */
      createRecordSurfaceSource(context, amount)
        .connect(createFilter(context, 'bandpass', 2500, { q: 0.5 }))
        .connect(output)
    },
  }
}

/* An old phone line: only the middle of the voice, a little crunchy. */
function telephoneGraph(amount: number): EffectGraph {
  return {
    tailSeconds: 0,
    connect(context, input, output) {
      const lowCut = context.createBiquadFilter()
      lowCut.type = 'highpass'
      lowCut.frequency.value = byAmount(amount, 300, 700)
      const highCut = context.createBiquadFilter()
      highCut.type = 'lowpass'
      /* 3.4 kHz is where a real phone line stops */
      highCut.frequency.value = byAmount(amount, 3400, 2000)
      const clip = context.createWaveShaper()
      clip.curve = createSoftClipCurve(byAmount(amount, 1, 6))
      clip.oversample = '2x'
      /* The clip pushes quiet parts up, about 8 dB at full drive: turned
       * back down so the effect isn't just louder */
      const level = createGain(context, byAmount(amount, 0.7, 0.4))
      input
        .connect(lowCut)
        .connect(highCut)
        .connect(clip)
        .connect(level)
        .connect(output)
    },
  }
}

/*
 * Ring modulation: the voice multiplied by a low sine, the classic sci-fi
 * robot. The sine drives the gain itself, so the voice swings between
 * +1 and -1 at that rate.
 */
function robotGraph(amount: number): EffectGraph {
  return {
    tailSeconds: 0,
    connect(context, input, output) {
      const ring = createGain(context, 0)
      wobble(context, ring.gain, byAmount(amount, 40, 90), 1)
      input.connect(ring).connect(output)
      /* Some of the plain voice at low amounts keeps the words clear */
      input
        .connect(createGain(context, byAmount(amount, 0.4, 0)))
        .connect(output)
    },
  }
}

/* Under water: muffled highs and a seasick pitch wobble. */
function underwaterGraph(amount: number): EffectGraph {
  const delaySeconds = 0.005

  return {
    tailSeconds: delaySeconds,
    connect(context, input, output) {
      const muffle = context.createBiquadFilter()
      muffle.type = 'lowpass'
      muffle.frequency.value = byAmount(amount, 1200, 500)
      const delay = context.createDelay(0.05)
      delay.delayTime.value = delaySeconds
      /* 5 Hz, about a singer's own vibrato rate, but much wider */
      wobble(context, delay.delayTime, 5, byAmount(amount, 0.0005, 0.002))
      input.connect(muffle).connect(delay).connect(output)
    },
  }
}

/* Runs live too: Choir Maker plays its tracks through one */
export function createRoomGraph(
  room: Exclude<Room, 'none'>,
  amount: number,
): EffectGraph {
  switch (room) {
    case 'echo':
      return echoGraph(amount)
    case 'hall':
      return hallGraph(amount)
    case 'shower':
      return showerGraph(amount)
  }
}

function createEffectGraph(
  effect: Exclude<VoiceEffect, 'original'>,
  amount: number,
): EffectGraph {
  switch (effect) {
    case 'studio':
      return studioGraph(amount)
    case 'choir':
      return choirGraph(amount)
    case 'vibrato':
      return vibratoGraph(amount)
    case 'tremolo':
      return tremoloGraph(amount)
    case 'flanger':
      return flangerGraph(amount)
    case 'telephone':
      return telephoneGraph(amount)
    case 'megaphone':
      return megaphoneGraph(amount)
    case 'lofi':
      return lofiGraph(amount)
    case 'distortion':
      return distortionGraph(amount)
    case 'robot':
      return robotGraph(amount)
    case 'underwater':
      return underwaterGraph(amount)
  }
}

/* The voice as sung, for Original with only the tone changed */
const PLAIN_GRAPH: EffectGraph = {
  tailSeconds: 0,
  connect(_context, input, output) {
    input.connect(output)
  },
}

/* `first` feeds `second`. Each graph caps its own tail, so they add up: a
 * room rings on after the effect's own tail is over. */
function chainGraphs(first: EffectGraph, second: EffectGraph): EffectGraph {
  return {
    tailSeconds: first.tailSeconds + second.tailSeconds,
    connect(context, input, output) {
      /* A gain of 1 passes the sound on unchanged: a node to join them at */
      const between = createGain(context, 1)
      first.connect(context, input, between)
      second.connect(context, between, output)
    },
  }
}

type EffectChoice = Pick<
  EffectSettings,
  'effect' | 'amount' | 'room' | 'roomAmount'
>

/* The effect and the room as one graph, in the order a listener hears them */
function createGraph({
  effect,
  amount,
  room,
  roomAmount,
}: EffectChoice): EffectGraph {
  const effectGraph =
    effect === 'original' ? PLAIN_GRAPH : createEffectGraph(effect, amount)
  if (room === 'none') return effectGraph

  const roomGraph = createRoomGraph(room, roomAmount)

  return LISTENER_SIDE_EFFECTS.includes(effect)
    ? chainGraphs(roomGraph, effectGraph)
    : chainGraphs(effectGraph, roomGraph)
}

/*
 * Bass and treble as shelves: everything below 250 Hz (the chest of a voice)
 * or above 4 kHz (its air and sparkle) turned up or down by the same amount.
 * Only the ones moved are added.
 */
function connectTone(
  context: BaseAudioContext,
  input: AudioNode,
  { bass, treble }: Tone,
): AudioNode {
  let node = input
  if (bass !== 0) {
    node = node.connect(createFilter(context, 'lowshelf', 250, { gain: bass }))
  }
  if (treble !== 0) {
    node = node.connect(
      createFilter(context, 'highshelf', 4000, { gain: treble }),
    )
  }

  return node
}

async function renderGraph(
  { samples, sampleRate }: TakeSource,
  graph: EffectGraph,
  tone: Tone,
): Promise<Float32Array> {
  const length = samples.length + Math.round(graph.tailSeconds * sampleRate)
  const context = new OfflineAudioContext(1, length, sampleRate)
  const buffer = context.createBuffer(1, samples.length, sampleRate)
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  const source = context.createBufferSource()
  source.buffer = buffer
  /* Before the effect and room, so an echo or hall repeats the voice as
   * shaped */
  graph.connect(
    context,
    connectTone(context, source, tone),
    context.destination,
  )
  source.start(0)
  const rendered = await context.startRendering()

  return rendered.getChannelData(0)
}

/* The sound in the room, ringing on after its end. May come out too loud, for
 * the caller to turn down. */
export function renderRoom(
  source: TakeSource,
  room: Exclude<Room, 'none'>,
  amount: number,
): Promise<Float32Array> {
  return renderGraph(source, createRoomGraph(room, amount), {
    bass: 0,
    treble: 0,
  })
}

/* What to turn `samples` down by so they can't clip: 1 when they don't */
export function peakLimitGain(samples: Float32Array): number {
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))

  return peak <= PEAK_LIMIT ? 1 : PEAK_LIMIT / peak
}

/* Never changes `samples`: the raw take is kept for the next effect. */
export function limitPeak(samples: Float32Array): Float32Array {
  const gain = peakLimitGain(samples)

  return gain === 1 ? samples : samples.map((sample) => sample * gain)
}

/* The take with the effect, the room and the tone on it, at the take's own
 * sample rate. A boost that would clip is caught by limitPeak. */
export async function renderEffect(
  source: TakeSource,
  choice: EffectChoice,
  tone: Tone,
): Promise<Float32Array> {
  const isFlat = tone.bass === 0 && tone.treble === 0
  if (choice.effect === 'original' && choice.room === 'none' && isFlat) {
    return source.samples
  }

  const played =
    choice.effect === 'lofi' ? skipGroove(source, choice.amount) : source

  return limitPeak(await renderGraph(played, createGraph(choice), tone))
}
