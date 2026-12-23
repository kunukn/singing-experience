// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  MAX_RECORDING_MS,
  type Take,
} from '@/components/song-analyser/useVoiceRecorder'
import { encodeWav, readBitDepth } from '@/components/song-analyser/wavEncoder'

import { COPY_TARGETS, type CopiedTake, copyTake } from './copyTake'

const { voiceEffects, choirMaker, songAnalyser } = COPY_TARGETS
const NOW = new Date(2026, 11, 23, 12, 0)
const RECORDED_AT = new Date(2026, 11, 1, 9, 30)
/* Low, so a minute of it is quick to make. The copy is made at the rate the
 * browser decodes to. */
const SAMPLE_RATE = 1000
const WAV_HEADER_BYTES = 44

const createTake = (changes: Partial<Take> = {}): Take => ({
  blob: encodeWav(new Float32Array(SAMPLE_RATE), SAMPLE_RATE),
  mimeType: 'audio/wav',
  recordedAt: RECORDED_AT,
  stopReason: 'limit',
  hasAutoGain: false,
  source: 'recorded',
  ...changes,
})

const uploaded = () => createTake({ source: 'uploaded', mimeType: 'audio/mp3' })

/* What the browser makes of any file: one level for each channel */
function decodeAs(seconds: number, channelLevels = [0.5]) {
  const length = seconds * SAMPLE_RATE
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = async () => ({
        length,
        sampleRate: SAMPLE_RATE,
        numberOfChannels: channelLevels.length,
        getChannelData: (channel: number) =>
          new Float32Array(length).fill(channelLevels[channel]),
      })
    },
  )
}

function expectCopied(result: Awaited<ReturnType<typeof copyTake>>) {
  if ('errorKey' in result) throw new Error(result.errorKey)

  return result
}

async function readWav({ take }: CopiedTake) {
  const view = new DataView(await take.blob.arrayBuffer())

  return {
    channels: view.getUint16(22, true),
    seconds: (view.byteLength - WAV_HEADER_BYTES) / 2 / SAMPLE_RATE,
    /* In the middle, clear of the fades */
    level:
      view.getInt16(
        WAV_HEADER_BYTES + 2 * Math.floor((view.byteLength - 44) / 4),
        true,
      ) / 32767,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('copyTake', () => {
  test.each([
    ['Voice Effects', voiceEffects],
    ['Choir Maker', choirMaker],
  ])('should bring a recording to %s as it is', async (_, target) => {
    const take = createTake()
    const trim = { startMs: 100, endMs: 800 }

    const copy = expectCopied(await copyTake({ take, trim }, target))

    expect(copy.take.blob).toBe(take.blob)
    expect(copy.trim).toEqual(trim)
  })

  /* Players and saved trims tell takes apart by it */
  test('should give a copy its own time, and no word on how it ended', async () => {
    const copy = expectCopied(
      await copyTake({ take: createTake(), trim: null }, voiceEffects),
    )

    expect(copy.take).toMatchObject({ recordedAt: NOW, stopReason: 'user' })
  })

  test('should keep both sides of a stereo file in Choir Maker', async () => {
    decodeAs(2, [0.8, 0])

    const copy = expectCopied(
      await copyTake({ take: uploaded(), trim: null }, choirMaker),
    )

    const wav = await readWav(copy)
    expect(wav.channels).toBe(1)
    expect(wav.level).toBeCloseTo(0.4, 2)
    expect(copy.take.mimeType).toBe('audio/wav')
  })

  test('should let a trim that fits open back out in Choir Maker', async () => {
    decodeAs(10)
    const trim = { startMs: 1000, endMs: 4000 }

    const copy = expectCopied(
      await copyTake({ take: uploaded(), trim }, choirMaker),
    )

    expect(copy.trim).toEqual(trim)
    expect((await readWav(copy)).seconds).toBe(10)
  })

  test('should cut a file too long for Choir Maker down to the part kept', async () => {
    decodeAs(100)

    const copy = expectCopied(
      await copyTake(
        { take: uploaded(), trim: { startMs: 50_000, endMs: 90_000 } },
        choirMaker,
      ),
    )

    expect(copy.trim).toBeNull()
    expect((await readWav(copy)).seconds).toBe(40)
  })

  test.each([
    ['all of it', null],
    ['the part kept', { startMs: 0, endMs: MAX_RECORDING_MS + 1000 }],
  ])('should refuse a file when %s is too long', async (_, trim) => {
    decodeAs(100)

    expect(await copyTake({ take: uploaded(), trim }, choirMaker)).toEqual({
      errorKey: 'copyFrom.tooLong',
    })
  })

  /* It has no trim handles, and would analyse what was cut away */
  test('should cut a trim out for Song Analyser, as sharp as it was', async () => {
    decodeAs(10)
    const take = createTake({
      blob: encodeWav(new Float32Array(SAMPLE_RATE), SAMPLE_RATE, 24),
    })

    const copy = expectCopied(
      await copyTake(
        { take, trim: { startMs: 1000, endMs: 4000 } },
        songAnalyser,
      ),
    )

    expect(copy.trim).toBeNull()
    expect(await readBitDepth(copy.take.blob, copy.take.mimeType)).toBe(24)
    /* 3 bytes a sample */
    expect(copy.take.blob.size - WAV_HEADER_BYTES).toBe(3 * SAMPLE_RATE * 3)
  })

  test('should say so when the browser cannot read a sound', async () => {
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData = async () => {
          throw new Error('not a sound')
        }
      },
    )

    expect(
      await copyTake({ take: uploaded(), trim: null }, choirMaker),
    ).toEqual({ errorKey: 'copyFrom.failed' })
  })
})
