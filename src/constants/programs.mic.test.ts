// @vitest-environment happy-dom
import { createHead } from '@unhead/vue/client'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest'
import {
  createMemoryHistory,
  createRouter,
  loadRouteLocation,
  RouterView,
} from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import { i18n } from '@/i18n'
import { games, hiddenPrograms, tools } from './programs'

/*
 * Every program that opens the mic from a button, on its real page. A new
 * program has to be added to one of the two lists below, so it can't skip
 * these checks: the same mic bugs were fixed one program at a time before.
 */
type MicStart = {
  /* The start button, by its text or by its test id */
  button: string | { testId: string }
  /* Where the button is, when the program doesn't open on it */
  tab?: string
  /* Runs on without a mic, on the piano; see useScaleDetector.test.ts */
  isPlayableWithoutMic?: boolean
}

const MIC_STARTS: Record<string, MicStart> = {
  singTone: { button: 'Play' },
  doReMi: { button: 'Start' },
  singTheKeys: { button: 'Start' },
  graceKelly: { button: 'Sing', tab: 'sing-live' },
  singFly: { button: 'Start' },
  noteRush: { button: 'Start' },
  circleOfFifths: { button: 'Start' },
  pitchDetector: { button: 'Start' },
  warmUp: { button: 'Start' },
  voiceRangeFinder: { button: { testId: 'voice-range-finder-start' } },
  scaleDetector: { button: 'Start', isPlayableWithoutMic: true },
  voiceEffects: { button: 'Record' },
  songAnalyser: { button: 'Record' },
  voiceLayers: { button: 'Record' },
  melodyWriter: { button: { testId: 'melody-writer-record' } },
  toneDetector: { button: 'Start' },
  tuner: { button: 'Start' },
}

/* These only listen for "See my voice", through useIdlePreview */
const PREVIEW_ONLY = ['notes', 'piano', 'guitar', 'voiceTuner']

const programs = [...games, ...tools, ...hiddenPrograms].filter(
  ({ key }) => !PREVIEW_ONLY.includes(key),
)

vi.mock('@/composables/toneEngine', async () => {
  const { createMockToneEngine } = await import('@/composables/toneEngine.mock')

  return { defaultToneEngine: createMockToneEngine() }
})

/* The Tuner prewarms its guitar samples; real Tone.js needs a real AudioContext */
vi.mock('@/composables/useGuitarSampler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/composables/useGuitarSampler')>()),
  prewarmStandardTuning: async () => {},
}))

/* Just enough audio graph for a detector to start on silence */
class SilentAudioContext {
  sampleRate = 48000
  state = 'running'
  currentTime = 0
  destination = {}
  private createNode = () => ({
    connect: (target: unknown) => target,
    disconnect: () => {},
    fftSize: 2048,
    frequencyBinCount: 1024,
    frequency: { value: 0 },
    Q: { value: 0 },
    gain: {
      value: 1,
      setValueAtTime: () => {},
      setTargetAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    },
    start: () => {},
    stop: () => {},
    getFloatTimeDomainData: () => {},
    getFloatFrequencyData: (levels: Float32Array) => levels.fill(-Infinity),
  })
  createAnalyser = this.createNode
  createBiquadFilter = this.createNode
  createGain = this.createNode
  createMediaStreamSource = this.createNode
  createOscillator = this.createNode
  audioWorklet = { addModule: async () => {} }
  addEventListener = () => {}
  removeEventListener = () => {}
  close = async () => {}
  resume = async () => {}
}

/* The recorder's capture node, which never hands over a sample */
class SilentAudioWorkletNode {
  port = { addEventListener: () => {}, start: () => {}, close: () => {} }
  addEventListener = () => {}
  connect = () => {}
  disconnect = () => {}
}

/* The permission prompts on screen, for a test to answer */
let prompts: { allow: () => void; deny: () => void }[] = []
let openMics = 0
let leavePage: (() => void) | null = null

function askForMic() {
  return new Promise<MediaStream>((resolve, reject) => {
    prompts.push({
      allow: () => {
        let isLive = true
        openMics++
        const track = {
          stop: () => {
            if (isLive) openMics--
            isLive = false
          },
          addEventListener: () => {},
          removeEventListener: () => {},
          getSettings: () => ({}),
        }
        resolve({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        } as unknown as MediaStream)
      },
      deny: () =>
        reject(new DOMException('Permission denied', 'NotAllowedError')),
    })
  })
}

async function openProgram(route: string, { button, tab }: MicStart) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push({ path: route, query: { tab } })
  const wrapper = mount(RouterView, {
    global: { plugins: [createHead(), createPinia(), router, i18n, PrimeVue] },
  })
  leavePage = () => wrapper.unmount()
  await flushPromises()

  const findStart = () =>
    typeof button === 'string'
      ? wrapper.findAll('button').find((found) => found.text() === button)
      : wrapper
          .findAll('button')
          .find((found) => found.attributes('data-testid') === button.testId)

  async function pressStart() {
    await findStart()?.trigger('click')
    await flushPromises()
  }

  const isOnStartScreen = () => {
    const start = findStart()

    return start !== undefined && start.attributes('disabled') === undefined
  }

  return { router, pressStart, isOnStartScreen }
}

/* Every page's code, for a computer busy with the rest of the checks */
const LOAD_PAGES_TIMEOUT_MS = 60_000

beforeAll(async () => {
  vi.stubGlobal('AudioContext', SilentAudioContext)
  /* Song Analyser and Voice Effects only record where this exists */
  vi.stubGlobal('AudioWorkletNode', SilentAudioWorkletNode)
  /* No sample downloads */
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: askForMic, enumerateDevices: async () => [] },
  })

  /* Pages load on first visit. Done here, or the first test of each program
   * would spend its own time limit on it, and time out on a busy computer. */
  const router = createRouter({ history: createMemoryHistory(), routes })
  await Promise.all(
    programs.map(({ route }) => loadRouteLocation(router.resolve(route))),
  )
}, LOAD_PAGES_TIMEOUT_MS)

beforeEach(() => {
  localStorage.clear()
  prompts = []
  openMics = 0
})

afterEach(() => {
  leavePage?.()
  leavePage = null
})

test('every program should be listed as opening the mic or not', () => {
  const listed = [...Object.keys(MIC_STARTS), ...PREVIEW_ONLY]

  expect(listed.toSorted()).toEqual(
    [...games, ...tools, ...hiddenPrograms].map(({ key }) => key).toSorted(),
  )
})

describe.each(programs)('$key and the mic', ({ key, route }) => {
  const micStart = MIC_STARTS[key]

  test.skipIf(micStart?.isPlayableWithoutMic)(
    'should stay on the start screen when the mic is refused',
    async () => {
      const { pressStart, isOnStartScreen } = await openProgram(route, micStart)
      expect(isOnStartScreen()).toBe(true)

      await pressStart()
      expect(prompts).toHaveLength(1)
      prompts[0].deny()
      await flushPromises()

      expect(isOnStartScreen()).toBe(true)
    },
  )

  test('should not leave the mic on when the singer left before it opened', async () => {
    const { pressStart } = await openProgram(route, micStart)
    await pressStart()

    leavePage?.()
    leavePage = null
    expect(prompts).toHaveLength(1)
    prompts[0].allow()
    await flushPromises()

    expect(openMics).toBe(0)
  })

  test('should open one mic when start is pressed twice', async () => {
    const { pressStart } = await openProgram(route, micStart)

    await pressStart()
    await pressStart()

    expect(prompts).toHaveLength(1)

    prompts[0].allow()
    await flushPromises()

    expect(openMics).toBe(1)
  })
})

test('Grace Kelly should not start behind another tab', async () => {
  const { router, pressStart } = await openProgram(
    '/grace-kelly-challenge',
    MIC_STARTS.graceKelly,
  )
  await pressStart()

  await router.replace({ query: { tab: 'harmony' } })
  await flushPromises()
  expect(prompts).toHaveLength(1)
  prompts[0].allow()
  await flushPromises()

  expect(openMics).toBe(0)
})
