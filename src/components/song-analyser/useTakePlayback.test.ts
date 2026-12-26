// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope, nextTick, reactive, type EffectScope } from 'vue'

import { useTakePlayback } from './useTakePlayback'

/*
 * Taken now: the last close() comes a moment after the final test, when
 * happy-dom may be gone and the global Event is one its EventTarget rejects.
 */
const DomEvent = Event

/* The audio clock, in seconds. Only a test moves it. */
let clock = 0
let contexts: FakeAudioContext[] = []
/* Every sound started: which version, from where, and whether it was stopped */
let started: FakeSource[] = []

const createParam = () => ({
  value: 1,
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
})

class FakeNode extends EventTarget {
  gain = createParam()
  connect = (next: unknown) => next
  disconnect = () => {}
}

class FakeSource extends FakeNode {
  buffer: { duration: number; name: string } | null = null
  offset = 0
  isStopped = false

  start(_when: number, offset: number) {
    this.offset = offset
    started.push(this)
  }

  stop() {
    this.isStopped = true
  }
}

class FakeAudioContext extends EventTarget {
  state = 'suspended'
  destination = {}
  /* Set when iOS has left the context dead: its clock stands still */
  frozenAt: number | null = null

  constructor() {
    super()
    contexts.push(this)
  }

  get currentTime() {
    return this.frozenAt ?? clock
  }

  createGain = () => new FakeNode()
  createBufferSource = () => new FakeSource()

  close() {
    this.state = 'closed'
    this.dispatchEvent(new DomEvent('statechange'))

    return Promise.resolve()
  }

  resume() {
    /* iOS never settles this one */
    if (this.state === 'interrupted') return new Promise<void>(() => {})

    this.state = 'running'

    return Promise.resolve()
  }
}

/* A version's "file" is its name and length: "echo:5" lasts 5 seconds */
class FakeOfflineAudioContext {
  async decodeAudioData(bytes: ArrayBuffer) {
    const [name, duration] = new TextDecoder().decode(bytes).split(':')
    if (name === 'broken') throw new Error('not a sound')

    return { name, duration: Number(duration) }
  }
}

const version = (name: string, seconds = 5) => new Blob([`${name}:${seconds}`])

let scope: EffectScope

async function setUp({ isPending = false, blob = version('plain') } = {}) {
  const source = reactive({ blob, isPending, startMs: 0, speed: 1 })
  scope = effectScope()
  const playback = scope.run(() => useTakePlayback(() => ({ ...source })))!
  await flushPromises()

  return { source, playback }
}

const sounding = () =>
  started
    .filter((source) => !source.isStopped)
    .map(({ buffer, offset }) => ({ name: buffer!.name, offset }))

beforeEach(() => {
  clock = 0
  contexts = []
  started = []
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.stubGlobal('OfflineAudioContext', FakeOfflineAudioContext)
})

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

describe('useTakePlayback - order', () => {
  test('should play from the start again after the end', async () => {
    const { playback } = await setUp()
    playback.play()
    await flushPromises()

    clock = 5
    started[0].dispatchEvent(new Event('ended'))
    expect(playback.isPlaying.value).toBe(false)

    playback.play()
    await flushPromises()

    expect(started.map(({ offset }) => offset)).toEqual([0, 0])
  })

  test('should carry on from where it was paused', async () => {
    const { playback } = await setUp()
    playback.play()
    await flushPromises()

    clock = 2
    playback.pause()
    expect(sounding()).toEqual([])

    clock = 9
    playback.play()
    await flushPromises()

    expect(sounding()).toEqual([{ name: 'plain', offset: 2 }])
  })

  test('should leave one sound playing after a jump', async () => {
    const { playback } = await setUp()
    playback.play()
    await flushPromises()

    playback.seekTo(4)
    playback.seekTo(1)

    expect(sounding()).toEqual([{ name: 'plain', offset: 1 }])
  })
})

describe('useTakePlayback - new version', () => {
  /* The browser reports the old sound's end only after the new one started */
  test('should play on when the version before it ends', async () => {
    const { source, playback } = await setUp()
    playback.play()
    await flushPromises()
    source.blob = version('echo')
    await flushPromises()

    started[0].dispatchEvent(new Event('ended'))

    expect(playback.isPlaying.value).toBe(true)
  })

  test('should wait for the new version when played while it is made', async () => {
    const { source, playback } = await setUp()
    source.isPending = true

    playback.play()
    await flushPromises()
    expect(sounding()).toEqual([])
    expect(playback.isWaiting.value).toBe(true)

    source.blob = version('echo')
    source.isPending = false
    await flushPromises()

    expect(sounding()).toEqual([{ name: 'echo', offset: 0 }])
    expect(playback.isWaiting.value).toBe(false)
  })

  test('should not start later when paused while waiting', async () => {
    const { source, playback } = await setUp({ isPending: true })
    playback.play()
    playback.pause()

    source.isPending = false
    await flushPromises()

    expect(started).toEqual([])
  })

  test('should play on from the same moment in the new version', async () => {
    const { source, playback } = await setUp()
    playback.play()
    await flushPromises()

    clock = 2
    source.isPending = true
    await nextTick()
    expect(sounding()).toEqual([{ name: 'plain', offset: 0 }])

    source.blob = version('echo')
    source.isPending = false
    await flushPromises()

    expect(sounding()).toEqual([{ name: 'echo', offset: 2 }])
  })

  /* 3 s into the whole take is 2 s into a version that starts at 1 s */
  test.each([
    { trimmedMs: 1000, expected: 2, name: 'the same moment of the take' },
    { trimmedMs: 4000, expected: 0, name: 'the start when it is cut away' },
  ])(
    'should move to $name when trimmed by $trimmedMs ms',
    async ({ trimmedMs, expected }) => {
      const { source, playback } = await setUp()
      playback.seekTo(3)

      source.blob = version('trimmed')
      source.startMs = trimmedMs
      await flushPromises()

      expect(playback.positionSeconds.value).toBe(expected)
    },
  )

  /* 3 s into the take is 6 s into a version at half speed, and 4 s into one
   * at half speed that starts 1 s in */
  test.each([
    { speed: 0.5, trimmedMs: 0, expected: 6 },
    { speed: 2, trimmedMs: 0, expected: 1.5 },
    { speed: 0.5, trimmedMs: 1000, expected: 4 },
  ])(
    'should keep the moment of the take at speed $speed, trimmed by $trimmedMs ms',
    async ({ speed, trimmedMs, expected }) => {
      const { source, playback } = await setUp({ blob: version('plain', 10) })
      playback.seekTo(3)

      source.blob = version('stretched', 10)
      source.startMs = trimmedMs
      source.speed = speed
      await flushPromises()

      expect(playback.positionSeconds.value).toBe(expected)
    },
  )

  test('should go back to the moment of the take from a stretched version', async () => {
    const { source, playback } = await setUp({ blob: version('slow', 10) })
    source.speed = 0.5
    source.blob = version('slower', 10)
    await flushPromises()
    playback.seekTo(6)

    source.speed = 1
    source.blob = version('plain', 10)
    await flushPromises()

    expect(playback.positionSeconds.value).toBe(3)
  })

  test('should keep the newest version when an older one is read last', async () => {
    const { source, playback } = await setUp()
    source.blob = version('old')
    await nextTick()
    source.blob = version('new')
    await flushPromises()

    playback.play()
    await flushPromises()

    expect(sounding()).toEqual([{ name: 'new', offset: 0 }])
  })
})

describe('useTakePlayback - stops', () => {
  test('should show as paused when the phone stops the sound', async () => {
    const { playback } = await setUp()
    playback.play()
    await flushPromises()

    clock = 2
    contexts[0].state = 'interrupted'
    contexts[0].dispatchEvent(new Event('statechange'))

    expect(playback.isPlaying.value).toBe(false)
    expect(playback.positionSeconds.value).toBe(2)
  })

  /* What iOS leaves behind after another app has used the sound */
  test.each([
    { state: 'interrupted', name: 'cannot be resumed' },
    { state: 'running', name: 'says it runs while its clock stands still' },
  ])('should play again when the old context $name', async ({ state }) => {
    const { playback } = await setUp()
    playback.play()
    await flushPromises()
    clock = 5
    started[0].dispatchEvent(new Event('ended'))
    contexts[0].state = state
    contexts[0].frozenAt = clock

    playback.play()
    await flushPromises()
    clock = 7
    playback.pause()

    expect(started).toHaveLength(2)
    expect(playback.positionSeconds.value).toBe(2)
  })

  test('should play on when the context before it closes', async () => {
    vi.useFakeTimers()
    try {
      const { playback } = await setUp()
      playback.play()
      await flushPromises()
      playback.pause()
      playback.play()
      await flushPromises()

      vi.runOnlyPendingTimers()

      expect(contexts[0].state).toBe('closed')
      expect(playback.isPlaying.value).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  test('should report a file that cannot be read, until the next version', async () => {
    const { source, playback } = await setUp({ blob: version('broken') })
    expect(playback.hasFailed.value).toBe(true)

    source.blob = version('plain')
    await flushPromises()

    expect(playback.hasFailed.value).toBe(false)
  })
})
