import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef, type EffectScope } from 'vue'

import { decodeTake } from '@/components/song-analyser/decodeTake'
import { createPitchTrack } from '@/components/song-analyser/pitchTrack'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import { encodeWav } from '@/components/song-analyser/wavEncoder'

import {
  findPitchTrackOffPage,
  retuneOffPage,
  shiftPitchOffPage,
  stretchTimeOffPage,
} from './pitchWorkerClient'
import { renderEffect } from './renderEffect'
import { MAX_CACHED_RENDERS, useEffectRender } from './useEffectRender'
import {
  DEFAULT_AMOUNT,
  SPEED_AS_SUNG,
  VOICE_EFFECTS,
  type EffectSettings,
  type TrimWindow,
  type VoiceEffect,
} from './voiceEffects'

vi.mock('@/components/song-analyser/decodeTake', () => ({
  decodeTake: vi.fn(),
}))

vi.mock('./pitchWorkerClient', () => ({
  findPitchTrackOffPage: vi.fn(),
  retuneOffPage: vi.fn(),
  shiftPitchOffPage: vi.fn(),
  stretchTimeOffPage: vi.fn(),
}))

vi.mock('./renderEffect', () => ({
  renderEffect: vi.fn(),
  limitPeak: (samples: Float32Array) => samples,
}))

const SAMPLE_RATE = 8000
const AUTOTUNED = new Float32Array(SAMPLE_RATE).fill(0.1)
const CARTOON = new Float32Array(SAMPLE_RATE).fill(0.3)
const STRETCHED = new Float32Array(SAMPLE_RATE * 2).fill(0.5)

function createTake(): Take {
  return {
    blob: encodeWav(new Float32Array(SAMPLE_RATE), SAMPLE_RATE),
    mimeType: 'audio/wav',
    recordedAt: new Date(),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  }
}

let scope: EffectScope

/* Runs the wait for a paint before each render, and everything after it */
const settle = () => vi.runAllTimersAsync()

function setUp(
  effect: VoiceEffect = 'studio',
  isAutotuneOn = false,
  transpose = 0,
  isCartoonOn = false,
) {
  const take = shallowRef<Take | null>(createTake())
  const settings = ref<EffectSettings>({
    effect,
    amount: DEFAULT_AMOUNT,
    room: 'none',
    roomAmount: DEFAULT_AMOUNT,
    isAutotuneOn,
    transpose,
    fineTune: 0,
    isCartoonOn,
    voiceColour: 0,
    bass: 0,
    treble: 0,
    speed: SPEED_AS_SUNG,
    trim: null,
  })
  scope = effectScope()
  const render = scope.run(() => useEffectRender(take, settings))!

  return { take, settings, ...render }
}

async function pick(settings: { value: EffectSettings }, effect: VoiceEffect) {
  settings.value = { ...settings.value, effect }
  await nextTick()
  await settle()
}

async function transposeTo(
  settings: { value: EffectSettings },
  transpose: number,
) {
  settings.value = { ...settings.value, transpose }
  await nextTick()
  await settle()
}

async function trimTo(
  settings: { value: EffectSettings },
  trim: TrimWindow | null,
) {
  settings.value = { ...settings.value, trim }
  await nextTick()
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(decodeTake)
    .mockReset()
    .mockImplementation(async () => ({
      samples: new Float32Array(SAMPLE_RATE),
      sampleRate: SAMPLE_RATE,
    }))
  vi.mocked(findPitchTrackOffPage)
    .mockReset()
    .mockImplementation(async (trackSource) => createPitchTrack(trackSource))
  vi.mocked(retuneOffPage).mockReset().mockResolvedValue(AUTOTUNED)
  vi.mocked(shiftPitchOffPage)
    .mockReset()
    .mockImplementation(async (source) =>
      CARTOON.subarray(0, source.samples.length),
    )
  vi.mocked(stretchTimeOffPage).mockReset().mockResolvedValue(STRETCHED)
  vi.mocked(renderEffect)
    .mockReset()
    .mockImplementation(async (source) => source.samples)
})

afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('useEffectRender', () => {
  test('should play the raw take for Original without rendering', async () => {
    const { take, rendered } = setUp('original')
    await settle()

    expect(rendered.value?.blob).toBe(take.value!.blob)
    expect(renderEffect).not.toHaveBeenCalled()
  })

  test('should reuse a render when going back to an effect', async () => {
    const { settings, rendered } = setUp('studio')
    await settle()
    const studio = rendered.value

    await pick(settings, 'robot')
    await pick(settings, 'studio')

    expect(renderEffect).toHaveBeenCalledTimes(2)
    expect(rendered.value).toBe(studio)
  })

  test('should forget the effect heard longest ago', async () => {
    const effects = VOICE_EFFECTS.filter((effect) => effect !== 'original')
    const { settings } = setUp(effects[0])
    await settle()

    for (const effect of effects.slice(1, MAX_CACHED_RENDERS + 1)) {
      await pick(settings, effect)
    }
    await pick(settings, effects[0])

    expect(renderEffect).toHaveBeenCalledTimes(MAX_CACHED_RENDERS + 2)
  })

  test('should show only the latest pick when an older render finishes last', async () => {
    let finishStudio: () => void = () => {}
    vi.mocked(renderEffect).mockImplementation((source, choice) =>
      choice.effect === 'studio'
        ? new Promise((resolve) => {
            finishStudio = () => resolve(source.samples)
          })
        : Promise.resolve(source.samples),
    )
    const { settings, rendered, isRendering } = setUp('studio')
    await settle()
    expect(isRendering.value).toBe(true)

    await pick(settings, 'robot')
    finishStudio()
    await settle()

    expect(rendered.value?.fileNameSuffix).toBe('robot')
    expect(isRendering.value).toBe(false)
  })

  test('should autotune once and put each effect on the autotuned take', async () => {
    const { settings, rendered } = setUp('studio', true)
    await settle()

    await pick(settings, 'robot')

    expect(retuneOffPage).toHaveBeenCalledTimes(1)
    expect(
      vi.mocked(renderEffect).mock.calls.map(([base]) => base.samples),
    ).toEqual([AUTOTUNED, AUTOTUNED])
    expect(rendered.value?.fileNameSuffix).toBe('autotune-robot')
  })

  test("should never put the previous take's autotune on a new take", async () => {
    /* Each take decodes to its own level, and the full-quality decodes finish
     * when the test says: A's only after B has replaced it */
    const levels = new Map<Blob, number>()
    const finishDecode = new Map<Blob, () => void>()
    vi.mocked(decodeTake).mockImplementation((blob, sampleRate) => {
      const source = {
        samples: new Float32Array(SAMPLE_RATE).fill(levels.get(blob)!),
        sampleRate: SAMPLE_RATE,
      }
      if (sampleRate === undefined) return Promise.resolve(source)

      return new Promise((resolve) => {
        finishDecode.set(blob, () => resolve(source))
      })
    })
    vi.mocked(retuneOffPage).mockImplementation(
      async (source) => source.samples,
    )
    const takeA = createTake()
    const takeB = createTake()
    levels.set(takeA.blob, 0.1).set(takeB.blob, 0.2)

    const { take } = setUp('studio', true)
    take.value = takeA
    await nextTick()
    await settle()
    take.value = takeB
    await nextTick()
    await settle()
    finishDecode.get(takeA.blob)!()
    await settle()
    finishDecode.get(takeB.blob)!()
    await settle()

    const lastBase = vi.mocked(renderEffect).mock.lastCall![0]
    expect(lastBase.samples[0]).toBeCloseTo(0.2)
  })

  test('should render again for a new take', async () => {
    const { take } = setUp('studio')
    await settle()

    take.value = createTake()
    await nextTick()
    await settle()

    expect(renderEffect).toHaveBeenCalledTimes(2)
    expect(decodeTake).toHaveBeenCalledTimes(2)
  })

  /* The player names its downloads after the take picked */
  test('should show the take just picked as sung while its effect renders', async () => {
    const { take, rendered, isRendering } = setUp('studio')
    await settle()
    const otherTake = createTake()

    take.value = otherTake
    await nextTick()

    expect(isRendering.value).toBe(true)
    expect(rendered.value?.blob).toBe(otherTake.blob)
    expect(rendered.value?.fileNameSuffix).toBeUndefined()

    await settle()
    expect(rendered.value?.blob).not.toBe(otherTake.blob)
    expect(rendered.value?.fileNameSuffix).toBe('studio')
  })

  test('should reuse each take’s own render when going back and forth', async () => {
    const { take, rendered } = setUp('studio')
    const firstTake = take.value
    await settle()
    const firstRender = rendered.value
    take.value = createTake()
    await nextTick()
    await settle()
    const secondRender = rendered.value

    take.value = firstTake
    await nextTick()

    expect(secondRender).not.toBe(firstRender)
    expect(rendered.value).toBe(firstRender)
    expect(renderEffect).toHaveBeenCalledTimes(2)
  })

  test('should not find the pitch again when going back to a take', async () => {
    const { take, settings } = setUp('studio', true)
    const firstTake = take.value
    await settle()
    take.value = createTake()
    await nextTick()
    await settle()

    take.value = firstTake
    await nextTick()
    await pick(settings, 'robot')

    /* Once for each take */
    expect(findPitchTrackOffPage).toHaveBeenCalledTimes(2)
  })

  test('should know the take length on Original before any render, and measure each new take again', async () => {
    const { take, durationMs } = setUp('original')
    await settle()

    expect(durationMs.value).toBe(1000)
    expect(renderEffect).not.toHaveBeenCalled()

    vi.mocked(decodeTake).mockImplementation(async () => ({
      samples: new Float32Array(SAMPLE_RATE * 3),
      sampleRate: SAMPLE_RATE,
    }))

    take.value = createTake()
    await nextTick()
    await settle()

    expect(durationMs.value).toBe(3000)
  })

  test('should put the effect on the trimmed part only', async () => {
    const { settings } = setUp('studio')
    await settle()

    await trimTo(settings, { startMs: 250, endMs: 750 })

    const lastBase = vi.mocked(renderEffect).mock.lastCall![0]
    expect(lastBase.samples.length).toBe(SAMPLE_RATE / 2)
  })

  /* The player needs it to find the same moment in a trimmed version */
  test('should say where in the take a trimmed version starts', async () => {
    const { settings, rendered } = setUp()
    await settle()

    await trimTo(settings, { startMs: 250, endMs: 750 })

    expect(rendered.value?.startMs).toBe(250)
  })

  test('should cut Original too when trimmed, instead of playing the raw take', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    await trimTo(settings, { startMs: 250, endMs: 750 })

    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.mimeType).toBe('audio/wav')
  })

  test('should trim the autotuned take without autotuning again', async () => {
    const { settings } = setUp('studio', true)
    await settle()

    await trimTo(settings, { startMs: 250, endMs: 750 })
    await trimTo(settings, { startMs: 0, endMs: 500 })

    expect(retuneOffPage).toHaveBeenCalledTimes(1)
    const lastBase = vi.mocked(renderEffect).mock.lastCall![0]
    expect(lastBase.samples[100]).toBeCloseTo(AUTOTUNED[0])
  })

  test('should transpose Original too, instead of playing the raw take', async () => {
    const { take, rendered } = setUp('original', false, 3)
    await settle()

    expect(retuneOffPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { isAutotuneOn: false, transpose: 3 },
    )
    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.fileNameSuffix).toBe('up3')
  })

  test('should put a room on Original, with no pitch search', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    settings.value = { ...settings.value, room: 'hall' }
    await nextTick()
    await settle()

    expect(renderEffect).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ effect: 'original', room: 'hall' }),
      { bass: 0, treble: 0 },
    )
    expect(findPitchTrackOffPage).not.toHaveBeenCalled()
    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.fileNameSuffix).toBe('hall')
  })

  test('should put the bass and treble on Original too, with no pitch search', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    settings.value = { ...settings.value, bass: 6, treble: -3 }
    await nextTick()
    await settle()

    expect(renderEffect).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ effect: 'original', room: 'none' }),
      { bass: 6, treble: -3 },
    )
    expect(findPitchTrackOffPage).not.toHaveBeenCalled()
    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.fileNameSuffix).toBe('bassup6-trebledown3')
  })

  test('should stretch Original to a new speed, before the effect, with no pitch search', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    settings.value = { ...settings.value, speed: 50 }
    await nextTick()
    await settle()

    expect(stretchTimeOffPage).toHaveBeenCalledWith(expect.anything(), 0.5)
    expect(vi.mocked(renderEffect).mock.lastCall![0].samples).toBe(STRETCHED)
    expect(findPitchTrackOffPage).not.toHaveBeenCalled()
    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.speed).toBe(0.5)
    expect(rendered.value?.fileNameSuffix).toBe('speed50')
  })

  test('should not stretch at the speed sung', async () => {
    const { settings, rendered } = setUp('robot')
    await settle()

    expect(stretchTimeOffPage).not.toHaveBeenCalled()
    expect(rendered.value?.speed).toBeUndefined()

    settings.value = { ...settings.value, speed: 150 }
    await nextTick()
    await settle()
    settings.value = { ...settings.value, speed: SPEED_AS_SUNG }
    await nextTick()
    await settle()

    expect(stretchTimeOffPage).toHaveBeenCalledTimes(1)
    expect(rendered.value?.speed).toBeUndefined()
  })

  test('should find the pitch once while the key moves', async () => {
    const { settings, rendered } = setUp('robot', true, 2)
    await settle()

    await transposeTo(settings, -4)
    await transposeTo(settings, 0)

    expect(findPitchTrackOffPage).toHaveBeenCalledTimes(1)
    expect(
      vi.mocked(retuneOffPage).mock.calls.map(([, , options]) => options),
    ).toEqual([
      { isAutotuneOn: true, transpose: 2 },
      { isAutotuneOn: true, transpose: -4 },
      { isAutotuneOn: true, transpose: 0 },
    ])
    expect(rendered.value?.fileNameSuffix).toBe('autotune-robot')
  })

  /* Up the cartoon way, pitch and vowels, then the pitch back down the
   * voice-keeping way: the note stays and only the vowels move */
  test('should make Voice lighter by shifting both ways', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    settings.value = { ...settings.value, voiceColour: 2 }
    await nextTick()
    await settle()

    expect(retuneOffPage).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      { isAutotuneOn: false, transpose: -2 },
    )
    /* Following the take's own pitch track, over the whole take: which
     * frames it moves is planCartoonShift's to say */
    const track = await vi.mocked(findPitchTrackOffPage).mock.results[0].value
    const shift = vi.mocked(shiftPitchOffPage).mock.lastCall![1]
    expect(shift).toMatchObject({ hopMs: track.hopMs })
    expect(
      typeof shift === 'number' ? 0 : shift.semitones.length * shift.hopMs,
    ).toBeGreaterThanOrEqual(1000)
    expect(rendered.value?.blob).not.toBe(take.value!.blob)
    expect(rendered.value?.fileNameSuffix).toBe('lighter2')
  })

  test('should change the key the cartoon way with no pitch search', async () => {
    const { rendered } = setUp('studio', false, 8, true)
    await settle()

    expect(findPitchTrackOffPage).not.toHaveBeenCalled()
    expect(retuneOffPage).not.toHaveBeenCalled()
    expect(vi.mocked(shiftPitchOffPage).mock.lastCall![1]).toBe(8)
    expect(vi.mocked(renderEffect).mock.lastCall![0].samples[0]).toBeCloseTo(
      CARTOON[0],
    )
    expect(rendered.value?.fileNameSuffix).toBe('cartoon-up8-studio')
  })

  test('should autotune first, then cartoon-shift only the part kept', async () => {
    const { settings } = setUp('studio', true, -8, true)
    await settle()

    await trimTo(settings, { startMs: 250, endMs: 750 })

    expect(
      vi.mocked(retuneOffPage).mock.calls.map(([, , options]) => options),
    ).toEqual([{ isAutotuneOn: true, transpose: 0 }])
    const [shifted, semitones] = vi.mocked(shiftPitchOffPage).mock.lastCall!
    expect(semitones).toBe(-8)
    expect(shifted.samples.length).toBe(SAMPLE_RATE / 2)
    expect(shifted.samples[100]).toBeCloseTo(AUTOTUNED[0])
  })

  test('should treat Cartoon voice in the key sung as no change at all', async () => {
    const { take, settings, rendered } = setUp('original')
    await settle()

    settings.value = { ...settings.value, isCartoonOn: true }
    await nextTick()
    await settle()

    expect(shiftPitchOffPage).not.toHaveBeenCalled()
    expect(rendered.value?.blob).toBe(take.value!.blob)
  })

  test('should report a take that cannot be decoded', async () => {
    vi.mocked(decodeTake).mockRejectedValue(new Error('not audio'))
    const { hasFailed, isRendering } = setUp('studio')
    await settle()

    expect(hasFailed.value).toBe(true)
    expect(isRendering.value).toBe(false)
  })
})
