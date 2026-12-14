import type { TakeSource } from '@/components/song-analyser/pitchTrack'

import { createImpulseResponse } from './impulseResponse'
import { shiftPitch } from './pitchShift'
import { byAmount, type VoiceEffect } from './voiceEffects'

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

/* A big room, from a made-up impulse response. */
function hallGraph(amount: number, sampleRate: number): EffectGraph {
  const seconds = byAmount(amount, 1, MAX_TAIL_SECONDS)
  const wetLevel = byAmount(amount, 0.2, 0.6)

  return {
    tailSeconds: seconds,
    connect(context, input, output) {
      const convolver = context.createConvolver()
      const impulseSamples = createImpulseResponse(sampleRate, seconds)
      const impulseBuffer = context.createBuffer(
        1,
        impulseSamples.length,
        sampleRate,
      )
      impulseBuffer.copyToChannel(impulseSamples, 0)
      /* Scales the impulse so the hall is about as loud as the voice */
      convolver.normalize = true
      convolver.buffer = impulseBuffer
      input.connect(createGain(context, 1 - wetLevel / 2)).connect(output)
      input
        .connect(convolver)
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

function createGraph(
  effect: Exclude<VoiceEffect, 'original' | 'chipmunk' | 'monster'>,
  amount: number,
  sampleRate: number,
): EffectGraph {
  switch (effect) {
    case 'echo':
      return echoGraph(amount)
    case 'hall':
      return hallGraph(amount, sampleRate)
    case 'choir':
      return choirGraph(amount)
    case 'telephone':
      return telephoneGraph(amount)
    case 'robot':
      return robotGraph(amount)
    case 'underwater':
      return underwaterGraph(amount)
  }
}

async function renderGraph(
  { samples, sampleRate }: TakeSource,
  graph: EffectGraph,
): Promise<Float32Array> {
  const length = samples.length + Math.round(graph.tailSeconds * sampleRate)
  const context = new OfflineAudioContext(1, length, sampleRate)
  const buffer = context.createBuffer(1, samples.length, sampleRate)
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  const source = context.createBufferSource()
  source.buffer = buffer
  graph.connect(context, source, context.destination)
  source.start(0)
  const rendered = await context.startRendering()

  return rendered.getChannelData(0)
}

/* Never changes `samples`: the raw take is kept for the next effect. */
export function limitPeak(samples: Float32Array): Float32Array {
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  if (peak <= PEAK_LIMIT) return samples

  const scale = PEAK_LIMIT / peak

  return samples.map((sample) => sample * scale)
}

/* The take with one effect on it, at the take's own sample rate. */
export async function renderEffect(
  source: TakeSource,
  effect: VoiceEffect,
  amount: number,
): Promise<Float32Array> {
  if (effect === 'original') return source.samples

  if (effect === 'chipmunk' || effect === 'monster') {
    const semitones = byAmount(amount, 3, 12) * (effect === 'chipmunk' ? 1 : -1)

    return limitPeak(shiftPitch(source.samples, source.sampleRate, semitones))
  }

  const graph = createGraph(effect, amount, source.sampleRate)

  return limitPeak(await renderGraph(source, graph))
}
