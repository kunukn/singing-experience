/* Stand-ins for the Web Audio nodes our own players use, recording what
 * was started, when, and how loud. A test moves the clock itself. */
export const fakeAudio = {
  clock: 0,
  contexts: [] as FakeAudioContext[],
  sources: [] as FakeSource[],
  oscillators: [] as FakeSource[],
}

export function resetFakeAudio() {
  fakeAudio.clock = 0
  fakeAudio.contexts = []
  fakeAudio.sources = []
  fakeAudio.oscillators = []
}

class FakeParam {
  value = 1
  setValueAtTime = () => {}
  linearRampToValueAtTime = () => {}
  exponentialRampToValueAtTime = () => {}
  /* As if the glide were already over */
  setTargetAtTime = (value: number) => {
    this.value = value
  }
}

class FakeNode extends EventTarget {
  gain = new FakeParam()
  frequency = new FakeParam()
  delayTime = new FakeParam()
  Q = new FakeParam()
  next: FakeNode | null = null

  connect(next: FakeNode) {
    this.next = next

    return next
  }

  disconnect() {}
}

export class FakeSource extends FakeNode {
  buffer: AudioBuffer | null = null
  startedAt = 0
  offset = 0
  duration = 0
  isStopped = false

  start(when: number, offset: number, duration: number) {
    /* As the browser does, however little it is below 0 */
    if (offset < 0) throw new RangeError(`Negative offset: ${offset}`)

    Object.assign(this, { startedAt: when, offset, duration })
  }

  stop() {
    this.isStopped = true
  }

  /* Source, edge fades, then the track's own level */
  get level() {
    return this.next!.next!.gain.value
  }
}

export class FakeAudioContext extends EventTarget {
  state = 'suspended'
  destination = new FakeNode()
  sampleRate = 48000
  baseLatency = 0
  outputLatency = 0

  constructor() {
    super()
    fakeAudio.contexts.push(this)
  }

  get currentTime() {
    return fakeAudio.clock
  }

  createGain = () => new FakeNode()
  createDelay = () => new FakeNode()
  createConvolver = () => new FakeNode()
  createBiquadFilter = () => new FakeNode()
  createBuffer = () => ({ copyToChannel: () => {} })

  createBufferSource() {
    const source = new FakeSource()
    fakeAudio.sources.push(source)

    return source
  }

  createOscillator() {
    const oscillator = new FakeSource()
    fakeAudio.oscillators.push(oscillator)

    return oscillator
  }

  setState(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }

  close() {
    this.setState('closed')

    return Promise.resolve()
  }

  resume() {
    this.state = 'running'

    return Promise.resolve()
  }
}

export function createFakeBuffer(seconds: number) {
  const samples = new Float32Array(seconds * 48000).fill(0.1)

  return {
    duration: seconds,
    getChannelData: () => samples,
  } as unknown as AudioBuffer
}
