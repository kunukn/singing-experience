// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import {
  createPlaybackVolumeNode,
  playbackVolumeToDecibels,
  playbackVolumeToGain,
} from './playbackVolume'
import { useSettings } from './useSettings'

/* Only what createPlaybackVolumeNode touches */
function createMockAudioContext() {
  const gainNode = {
    gain: { value: 1, setTargetAtTime: vi.fn() },
    connect: vi.fn(),
  }
  const context = {
    currentTime: 2,
    destination: {},
    createGain: vi.fn(() => gainNode),
  }

  return { context: context as unknown as AudioContext, gainNode }
}

describe('playbackVolume', () => {
  const { playbackVolume } = useSettings()

  afterEach(() => {
    playbackVolume.value = 1
  })

  test.each([
    { volume: 1, decibels: 0 },
    { volume: 0.5, decibels: -10 },
    { volume: 0.25, decibels: -20 },
  ])(
    'takes 10 dB off for each halving: $volume is $decibels dB',
    ({ volume, decibels }) => {
      expect(playbackVolumeToDecibels(volume)).toBeCloseTo(decibels, 6)
    },
  )

  test('leaves full volume untouched and makes half sound half as loud', () => {
    expect(playbackVolumeToGain(1)).toBeCloseTo(1, 6)
    /* -10 dB as amplitude, worked out by hand: 10^(-10/20) */
    expect(playbackVolumeToGain(0.5)).toBeCloseTo(0.3162, 4)
  })

  test('makes 0% fully silent, not just very quiet', () => {
    expect(playbackVolumeToGain(0)).toBe(0)
  })

  test('should start the node at the current setting and feed the speakers', () => {
    playbackVolume.value = 0.5
    const { context, gainNode } = createMockAudioContext()

    createPlaybackVolumeNode(context)

    expect(gainNode.gain.value).toBeCloseTo(0.3162, 4)
    expect(gainNode.connect).toHaveBeenCalledWith(context.destination)
  })

  test('should glide to a new setting, and stop following once stopped', async () => {
    const { context, gainNode } = createMockAudioContext()
    const { stop } = createPlaybackVolumeNode(context)

    playbackVolume.value = 0.25
    await nextTick()

    expect(gainNode.gain.setTargetAtTime).toHaveBeenCalledTimes(1)
    const [target, startTime] = gainNode.gain.setTargetAtTime.mock.calls[0]
    /* -20 dB as amplitude */
    expect(target).toBeCloseTo(0.1, 6)
    expect(startTime).toBe(context.currentTime)

    stop()
    playbackVolume.value = 1
    await nextTick()

    expect(gainNode.gain.setTargetAtTime).toHaveBeenCalledTimes(1)
  })
})
