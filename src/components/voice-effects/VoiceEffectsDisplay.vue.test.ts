// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'

import MelodyMap from '@/components/song-analyser/MelodyMap.vue'
import { createPitchTrack } from '@/components/song-analyser/pitchTrack'
import TakePlayer from '@/components/song-analyser/TakePlayer.vue'
import type {
  RecorderStatus,
  Take,
} from '@/components/song-analyser/useVoiceRecorder'
import {
  DEFAULT_PREVIEW_ENABLED,
  DEFAULT_SAVE_RECORDINGS,
  useSettings,
} from '@/composables/useSettings'
import en from '@/locales/en.json'

import type { AutotuneMap } from './useAutotuneMap'
import {
  DEFAULT_AMOUNT,
  MIN_TRIM_MS,
  FINE_TUNE_MAX,
  FINE_TUNE_MIN,
  OWN_VOICE_TRANSPOSE_LIMIT,
  TRANSPOSE_MAX,
  TRANSPOSE_MIN,
  SPEED_AS_SUNG,
  TRIM_STEP_MS,
} from './voiceEffects'
import VoiceEffectsDisplay from './VoiceEffectsDisplay.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const RECORD = '[data-testid="effects-record"]'
const STOP = '[data-testid="effects-stop"]'

let wrapper: VueWrapper

function mountDisplay() {
  wrapper = mount(VoiceEffectsDisplay, {
    props: {
      status: 'idle' as RecorderStatus,
      elapsedMs: 0,
      take: null,
      errorKey: null,
      rendered: null,
      isRendering: false,
      hasRenderFailed: false,
      effect: 'studio',
      amount: DEFAULT_AMOUNT,
      room: 'none',
      roomAmount: DEFAULT_AMOUNT,
      isAutotuneOn: false,
      transpose: 0,
      fineTune: 0,
      isCartoonOn: false,
      voiceColour: 0,
      bass: 0,
      treble: 0,
      speed: SPEED_AS_SUNG,
      durationMs: null,
      trim: null,
    },
    /* Attached, so focus is real */
    attachTo: document.body,
    global: { plugins: [i18n, PrimeVue] },
  })

  return wrapper
}

/* What the page does once the singer presses Record: starting, then recording */
async function startRecording() {
  await wrapper.setProps({ status: 'starting' })
  await wrapper.setProps({ status: 'recording' })
}

/* Settings are module-level refs, which clearing localStorage alone does
 * not reset. */
beforeEach(() => {
  localStorage.clear()
  useSettings().isSaveRecordingsEnabled.value = DEFAULT_SAVE_RECORDINGS
  useSettings().isPreviewEnabled.value = DEFAULT_PREVIEW_ENABLED
})

afterEach(() => {
  wrapper?.unmount()
})

describe('VoiceEffectsDisplay - hint', () => {
  test.each([
    { isSaving: true, shown: en.songAnalyser.storage.saved },
    { isSaving: false, shown: en.songAnalyser.storage.memoryOnly },
  ])(
    'should say how long the recording is kept when saving is $isSaving',
    ({ isSaving, shown }) => {
      useSettings().isSaveRecordingsEnabled.value = isSaving
      mountDisplay()

      expect(wrapper.text()).toContain(shown)
    },
  )
})

describe('VoiceEffectsDisplay - keyboard', () => {
  test('should move focus to Stop when Record was pressed from the keyboard', async () => {
    mountDisplay()
    const record = wrapper.get<HTMLButtonElement>(RECORD)

    record.element.focus()
    await record.trigger('click')
    await startRecording()

    expect(document.activeElement).toBe(wrapper.get(STOP).element)
  })

  test('should leave focus alone when Record had no focus', async () => {
    mountDisplay()

    await wrapper.get(RECORD).trigger('click')
    await startRecording()

    expect(document.activeElement).not.toBe(wrapper.get(STOP).element)
  })

  test('should forget the request when recording never started', async () => {
    mountDisplay()
    const record = wrapper.get<HTMLButtonElement>(RECORD)

    record.element.focus()
    await record.trigger('click')
    await wrapper.setProps({ status: 'starting' })
    await wrapper.setProps({ status: 'idle' })
    await startRecording()

    expect(document.activeElement).not.toBe(wrapper.get(STOP).element)
  })

  test('should move focus back to Record when recording ends with Stop focused', async () => {
    mountDisplay()
    await wrapper.setProps({ status: 'recording' })
    wrapper.get<HTMLButtonElement>(STOP).element.focus()

    /* Pressed, or the time limit: either way the status goes back to idle */
    await wrapper.setProps({ status: 'idle' })

    expect(document.activeElement).toBe(wrapper.get(RECORD).element)
  })

  test('should leave focus alone when recording ends without Stop focused', async () => {
    mountDisplay()
    await wrapper.setProps({ status: 'recording' })

    await wrapper.setProps({ status: 'idle' })

    expect(document.activeElement).not.toBe(wrapper.get(RECORD).element)
  })
})

const KEEP_OLD_TAKE = '[data-testid="effects-keep-old-take"]'

describe('VoiceEffectsDisplay - spots', () => {
  const SPOTS = '[data-testid="take-spots"]'
  const KEEP_BOTH = '[data-testid="take-keep-both"]'
  const spotButtons = () => wrapper.get(SPOTS).findAll('button')

  test('should offer no spots until there is a take', async () => {
    mountDisplay()
    await wrapper.setProps({ filledSpots: [false, false, false] })
    expect(wrapper.find(SPOTS).exists()).toBe(false)

    await wrapper.setProps({ filledSpots: [true, false, false] })
    expect(wrapper.find(SPOTS).exists()).toBe(true)
  })

  test('should name each spot and pick the one pressed', async () => {
    mountDisplay()
    await wrapper.setProps({ filledSpots: [true, false, false] })

    expect(spotButtons()[0].text()).toContain('Recording 1')
    expect(spotButtons()[1].text()).toContain('Empty spot 2')
    await spotButtons()[1].trigger('click')

    expect(wrapper.emitted('update:selectedSpot')).toEqual([[1]])
  })

  test('should lock the pick while a take is on its way', async () => {
    mountDisplay()
    await wrapper.setProps({
      filledSpots: [true, false, false],
      canKeepBoth: true,
    })
    expect(spotButtons()[1].attributes('disabled')).toBeUndefined()
    expect(wrapper.find(KEEP_BOTH).exists()).toBe(true)

    for (const props of [
      { status: 'starting' as const },
      { status: 'recording' as const },
      { status: 'idle' as const, isOpeningFile: true },
    ]) {
      await wrapper.setProps(props)
      expect(spotButtons()[1].attributes('disabled')).toBeDefined()
      expect(wrapper.find(KEEP_BOTH).exists()).toBe(false)
    }
  })

  test('should ask to keep both and move focus to the picked spot', async () => {
    mountDisplay()
    await wrapper.setProps({
      filledSpots: [true, false, false],
      canKeepBoth: true,
      /* What the page does: the new take moves to the second spot */
      onKeepBoth: () =>
        wrapper.setProps({
          filledSpots: [true, true, false],
          selectedSpot: 1,
          canKeepBoth: false,
        }),
    })

    await wrapper.get(KEEP_BOTH).trigger('click')
    await nextTick()

    expect(wrapper.find(KEEP_BOTH).exists()).toBe(false)
    expect(document.activeElement).toBe(spotButtons()[1].element)
  })

  test('should say what Record again does once every spot is full', async () => {
    const hint = () => wrapper.get('[data-testid="take-spots-hint"]').text()
    mountDisplay()
    await wrapper.setProps({ filledSpots: [true, true, false] })
    expect(hint()).toBe(en.songAnalyser.spots.hint)

    await wrapper.setProps({ filledSpots: [true, true, true] })
    expect(hint()).toBe(en.songAnalyser.spots.hintFull)
  })
})

describe('VoiceEffectsDisplay - keep old take', () => {
  test('should offer Keep old take only while recording over a take', async () => {
    await mountWithTake(null)
    expect(wrapper.find(KEEP_OLD_TAKE).exists()).toBe(false)

    await startRecording()
    expect(wrapper.find(KEEP_OLD_TAKE).exists()).toBe(true)

    await wrapper.setProps({ take: null })
    expect(wrapper.find(KEEP_OLD_TAKE).exists()).toBe(false)
  })

  test('should ask to cancel and hand focus to Record when it was focused', async () => {
    await mountWithTake(null)
    await startRecording()
    const keepOldTake = wrapper.get<HTMLButtonElement>(KEEP_OLD_TAKE)

    keepOldTake.element.focus()
    await keepOldTake.trigger('click')
    await wrapper.setProps({ status: 'idle' })

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(document.activeElement).toBe(wrapper.get(RECORD).element)
  })
})

const TEN_SECONDS_MS = 10_000

function mountWithTake(trim: { startMs: number; endMs: number } | null) {
  const take: Take = {
    blob: new Blob([], { type: 'audio/wav' }),
    mimeType: 'audio/wav',
    recordedAt: new Date(),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  }
  mountDisplay()

  return wrapper.setProps({ take, durationMs: TEN_SECONDS_MS, trim })
}

function trimHandles() {
  const [start, end] = wrapper.findAll(
    '[data-testid="effect-trim"] [role="slider"]',
  )

  return { start, end }
}

function trimTime() {
  return wrapper.get('[data-testid="effect-trim-time"]').text()
}

describe('VoiceEffectsDisplay - trim', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should show the whole take before any trim, and cut it once the handle rests', async () => {
    await mountWithTake(null)

    expect(trimTime()).toBe('0:00.0 – 0:10.0')

    await trimHandles().start.trigger('keydown', { code: 'ArrowRight' })
    expect(wrapper.emitted('update:trim')).toBeUndefined()
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:trim')?.at(-1)).toEqual([
      { startMs: TRIM_STEP_MS, endMs: TEN_SECONDS_MS },
    ])
  })

  test('should keep the whole take when both handles are back at the ends', async () => {
    await mountWithTake({ startMs: TRIM_STEP_MS, endMs: TEN_SECONDS_MS })

    await trimHandles().start.trigger('keydown', { code: 'ArrowLeft' })
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:trim')?.at(-1)).toEqual([null])
  })

  test('should move the handle nearer a tap on the bar', async () => {
    await mountWithTake(null)
    /* happy-dom lays nothing out: a 1000 px bar at the left edge, so each px
     * is 10 ms of the ten-second take */
    const bar = wrapper.get(
      '[data-testid="effect-trim"] [data-pc-name="slider"]',
    )
    bar.element.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 20)
    Object.defineProperty(bar.element, 'offsetWidth', { value: 1000 })

    /* Before any handle is used, PrimeVue sends a tap to the end handle: a
     * tap near the start would squeeze the part to its shortest */
    await bar.trigger('click', { clientX: 200, pageX: 200 })
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:trim')?.at(-1)).toEqual([
      { startMs: 2000, endMs: TEN_SECONDS_MS },
    ])
  })

  test('should keep the handles apart by the shortest part', async () => {
    const shortest = { startMs: 2000, endMs: 2000 + MIN_TRIM_MS }
    await mountWithTake(shortest)

    await trimHandles().end.trigger('keydown', { code: 'ArrowLeft' })
    await trimHandles().start.trigger('keydown', { code: 'ArrowRight' })
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:trim')).toBeUndefined()
    expect(trimTime()).toBe('0:02.0 – 0:02.5')
  })
})

/* Real timers: Vue drops an event that bubbles to a listener attached at
 * the same Date.now(), and fake timers stop the clock */
describe('VoiceEffectsDisplay - trim by touch', () => {
  /* iOS ends a touch drag with a tap where it began, which PrimeVue would
   * take for a tap on the bar and send the handle back. Only a cancelled
   * touchend stops that tap, and only the browser skips it, so the cancel
   * is what can be checked here. See
   * docs/research/ios-drag-ends-in-tap-2026-12-16.md */
  test.each([
    { from: 'a handle', isCancelled: true },
    { from: 'the bar', isCancelled: false },
  ])(
    'should cancel the end of a touch from $from: $isCancelled',
    async ({ from, isCancelled }) => {
      await mountWithTake(null)
      const target =
        from === 'a handle'
          ? trimHandles().start.element
          : wrapper.get('[data-testid="effect-trim"] [data-pc-name="slider"]')
              .element
      const touchEnd = new TouchEvent('touchend', {
        bubbles: true,
        cancelable: true,
      })

      target.dispatchEvent(touchEnd)

      expect(touchEnd.defaultPrevented).toBe(isCancelled)
    },
  )
})

describe('VoiceEffectsDisplay - amount', () => {
  const amountHandle = () =>
    wrapper.get('[data-testid="effect-amount"] [role="slider"]')
  const amountLevel = () =>
    wrapper.get('[data-testid="effect-amount-level"]').text()

  /* Steps of 10 up to 100, shown as a level out of 10. The lowest is 1, not
   * 0: the effect still sounds there. */
  test.each([
    { amount: 10, shown: '1 of 10' },
    { amount: 100, shown: '10 of 10' },
  ])(
    'should show an amount of $amount as $shown',
    async ({ amount, shown }) => {
      await mountWithTake(null)
      await wrapper.setProps({ amount })

      expect(amountLevel()).toBe(shown)
      expect(amountHandle().attributes('aria-valuetext')).toBe(shown)
    },
  )

  test('should show the new level as soon as the slider moves', async () => {
    await mountWithTake(null)
    await wrapper.setProps({ amount: 50 })

    await amountHandle().trigger('keydown', { code: 'ArrowRight' })

    expect(amountLevel()).toBe('6 of 10')
  })
})

describe('VoiceEffectsDisplay - room', () => {
  const roomAmount = () => wrapper.get('[data-testid="room-amount"]')

  test('should pick a room on top of the effect', async () => {
    await mountWithTake(null)

    await wrapper.get('[data-testid="room-hall"] input').setValue(true)

    expect(wrapper.emitted('update:room')?.at(-1)).toEqual(['hall'])
    expect(wrapper.emitted('update:effect')).toBeUndefined()
  })

  /* Its own level, apart from the effect's */
  test('should show the room amount as a level of its own', async () => {
    await mountWithTake(null)
    await wrapper.setProps({ room: 'echo', amount: 10, roomAmount: 70 })

    expect(wrapper.get('[data-testid="room-amount-level"]').text()).toBe(
      '7 of 10',
    )
    expect(
      roomAmount().get('[role="slider"]').attributes('aria-valuetext'),
    ).toBe('7 of 10')
  })
})

describe('VoiceEffectsDisplay - tone', () => {
  const bassHandle = () =>
    wrapper.get('[data-testid="effect-bass"] [role="slider"]')
  const bassReadout = () =>
    wrapper
      .get('[data-testid="effect-bass"] [data-testid="tone-slider-readout"]')
      .text()

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /* Steps from flat, signed, whatever the unit: 6 dB is two steps up */
  test.each([
    { bass: 0, shown: 'Normal' },
    { bass: -12, shown: '-4' },
  ])('should show a bass of $bass dB as $shown', async ({ bass, shown }) => {
    await mountWithTake(null)
    await wrapper.setProps({ bass })

    expect(bassReadout()).toBe(shown)
    expect(bassHandle().attributes('aria-valuetext')).toBe(shown)
  })

  test('should change the bass once the slider rests, not at every step', async () => {
    await mountWithTake(null)

    await bassHandle().trigger('keydown', { code: 'ArrowRight' })
    await bassHandle().trigger('keydown', { code: 'ArrowRight' })
    expect(bassReadout()).toBe('+2')
    expect(wrapper.emitted('update:bass')).toBeUndefined()
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:bass')).toEqual([[6]])
  })
})

describe('VoiceEffectsDisplay - slider ticks', () => {
  const ticks = (slider: string) =>
    wrapper.findAll(`[data-testid="${slider}"] [data-testid="slider-tick"]`)

  /* One tick per stop, so a stepped slider reads as stepped */
  test.each([
    { slider: 'effect-amount', count: 10, zeroTicks: 0 },
    { slider: 'effect-transpose', count: 25, zeroTicks: 1 },
    { slider: 'effect-voice-colour', count: 9, zeroTicks: 1 },
    { slider: 'effect-bass', count: 9, zeroTicks: 1 },
  ])(
    'should draw $count ticks on $slider, $zeroTicks at zero',
    async ({ slider, count, zeroTicks }) => {
      await mountWithTake(null)

      expect(ticks(slider)).toHaveLength(count)
      expect(
        ticks(slider).filter((tick) => tick.attributes('data-zero') === 'true'),
      ).toHaveLength(zeroTicks)
    },
  )

  /* Taller ticks, named above the track, so a stop needs no counting */
  test.each([
    { slider: 'effect-transpose', labels: ['-12', '-7', '0', '+7', '+12'] },
    { slider: 'effect-fine-tune', labels: ['-50', '0', '+50'] },
    { slider: 'effect-amount', labels: ['1', '5', '10'] },
    { slider: 'room-amount', labels: ['1', '5', '10'] },
    { slider: 'effect-voice-colour', labels: [] },
  ])('should mark $labels on $slider', async ({ slider, labels }) => {
    await mountWithTake(null)

    expect(
      ticks(slider).filter(
        (tick) => tick.attributes('data-landmark') === 'true',
      ),
    ).toHaveLength(labels.length)
    expect(
      wrapper
        .findAll(`[data-testid="${slider}"] [data-testid="slider-landmark"]`)
        .map((label) => label.text()),
    ).toEqual(labels)
  })

  /* The level alone over the handle: the readout carries the "of 10" */
  test.each(['effect-amount', 'room-amount'])(
    'should name the level over the handle of $0 as it moves',
    async (slider) => {
      const handle = () =>
        wrapper.get(`[data-testid="${slider}"] [role="slider"]`)
      const overHandle = () =>
        wrapper.get(`[data-testid="${slider}"] [data-testid="slider-current"]`)
      await mountWithTake(null)
      const level = Number(overHandle().text())

      await handle().trigger('keydown', { code: 'ArrowRight' })

      expect(overHandle().text()).toBe(String(level + 1))
    },
  )

  /* The count of steps over the handle, as the readout counts them */
  test.each(['effect-voice-colour', 'effect-bass', 'effect-treble'])(
    'should count the steps over the handle of $0 as it moves',
    async (slider) => {
      const handle = () =>
        wrapper.get(`[data-testid="${slider}"] [role="slider"]`)
      const overHandle = () =>
        wrapper.get(`[data-testid="${slider}"] [data-testid="slider-current"]`)
      await mountWithTake(null)
      expect(overHandle().text()).toBe('0')

      await handle().trigger('keydown', { code: 'ArrowRight' })

      expect(overHandle().text()).toBe('+1')
    },
  )
})

describe('VoiceEffectsDisplay - back to original', () => {
  const BACK = '[data-testid="effects-back-to-original"]'
  const backButton = () => wrapper.get(BACK)
  const AS_SUNG = { effect: 'original', room: 'none' } as const

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /* What can't be heard can't be undone: the trim is no sound, and Cartoon
   * voice in the key sung changes nothing */
  test('should be greyed out while the take sounds as sung', async () => {
    await mountWithTake({ startMs: 1000, endMs: 5000 })
    await wrapper.setProps({ ...AS_SUNG, isCartoonOn: true, amount: 100 })

    expect(backButton().attributes('disabled')).toBeDefined()
  })

  test.each([
    { effect: 'choir' },
    { room: 'echo' },
    { isAutotuneOn: true },
    { transpose: -2 },
    { fineTune: -1 },
    { speed: 150 },
  ])('should be ready once $0 changes the sound', async (change) => {
    await mountWithTake(null)
    await wrapper.setProps({ ...AS_SUNG, ...change })

    expect(backButton().attributes('disabled')).toBeUndefined()
  })

  test('should put every sound setting back and keep the trim', async () => {
    await mountWithTake({ startMs: 1000, endMs: 5000 })
    await wrapper.setProps({
      effect: 'distortion',
      amount: 80,
      room: 'hall',
      roomAmount: 90,
      isAutotuneOn: true,
      transpose: 3,
      fineTune: -32,
      isCartoonOn: true,
      voiceColour: -2,
      bass: 6,
      treble: 3,
      speed: 75,
    })

    await backButton().trigger('click')

    expect(wrapper.emitted('update:effect')?.at(-1)).toEqual(['original'])
    expect(wrapper.emitted('update:amount')?.at(-1)).toEqual([DEFAULT_AMOUNT])
    expect(wrapper.emitted('update:room')?.at(-1)).toEqual(['none'])
    expect(wrapper.emitted('update:roomAmount')?.at(-1)).toEqual([
      DEFAULT_AMOUNT,
    ])
    expect(wrapper.emitted('update:isAutotuneOn')?.at(-1)).toEqual([false])
    expect(wrapper.emitted('update:transpose')?.at(-1)).toEqual([0])
    expect(wrapper.emitted('update:fineTune')?.at(-1)).toEqual([0])
    expect(wrapper.emitted('update:isCartoonOn')?.at(-1)).toEqual([false])
    expect(wrapper.emitted('update:voiceColour')?.at(-1)).toEqual([0])
    expect(wrapper.emitted('update:bass')?.at(-1)).toEqual([0])
    expect(wrapper.emitted('update:treble')?.at(-1)).toEqual([0])
    expect(wrapper.emitted('update:speed')?.at(-1)).toEqual([SPEED_AS_SUNG])
    expect(wrapper.emitted('update:trim')).toBeUndefined()
  })

  /* The slider waits to rest before it sets the bass: a reset in that wait
   * must not be undone when it does */
  test('should win over a slider that has not settled yet', async () => {
    await mountWithTake(null)
    await wrapper.setProps(AS_SUNG)
    const bassHandle = wrapper.get(
      '[data-testid="effect-bass"] [role="slider"]',
    )
    await bassHandle.trigger('keydown', { code: 'ArrowRight' })
    expect(backButton().attributes('disabled')).toBeUndefined()

    await backButton().trigger('click')
    await vi.runAllTimersAsync()

    /* The bass was flat all along: the step the slider took never lands */
    expect(wrapper.emitted('update:bass')).toBeUndefined()
    expect(
      wrapper
        .get('[data-testid="effect-bass"] [data-testid="tone-slider-readout"]')
        .text(),
    ).toBe('Normal')
  })
})

describe('VoiceEffectsDisplay - transpose', () => {
  const transposeHandle = () =>
    wrapper.get('[data-testid="effect-transpose"] [role="slider"]')
  const transposeSteps = () =>
    wrapper.get('[data-testid="effect-transpose-steps"]').text()
  const transposeInterval = () =>
    wrapper.get('[data-testid="effect-transpose-interval"]').text()

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /* Signed, so up and down can't be mixed up, and singular for one step;
   * the interval under it, named the same either way */
  test.each([
    { transpose: 0, steps: 'Same key', interval: '', spoken: 'Same key' },
    {
      transpose: 1,
      steps: '+1 semitone',
      interval: 'Minor second',
      spoken: '+1 semitone, Minor second',
    },
    {
      transpose: -2,
      steps: '-2 semitones',
      interval: 'Major second',
      spoken: '-2 semitones, Major second',
    },
    {
      transpose: 7,
      steps: '+7 semitones',
      interval: 'Fifth',
      spoken: '+7 semitones, Fifth',
    },
    {
      transpose: -12,
      steps: '-12 semitones',
      interval: 'Octave',
      spoken: '-12 semitones, Octave',
    },
  ])(
    'should show a transpose of $transpose as $steps, $interval',
    async ({ transpose, steps, interval, spoken }) => {
      await mountWithTake(null)
      await wrapper.setProps({ transpose })

      expect(transposeSteps()).toBe(steps)
      expect(transposeInterval()).toBe(interval)
      expect(transposeHandle().attributes('aria-valuetext')).toBe(spoken)
    },
  )

  test('should change the key once the slider rests, not at every step', async () => {
    await mountWithTake(null)

    await transposeHandle().trigger('keydown', { code: 'ArrowLeft' })
    await transposeHandle().trigger('keydown', { code: 'ArrowLeft' })
    expect(transposeSteps()).toBe('-2 semitones')
    expect(wrapper.emitted('update:transpose')).toBeUndefined()
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:transpose')).toEqual([[-2]])
  })

  /* Over the handle, so the eye that follows it needn't look to the readout;
   * it follows the slide, not the rest, as the readout does */
  test('should name the key over the handle as the slider moves', async () => {
    const overHandle = () =>
      wrapper.get(
        '[data-testid="effect-transpose"] [data-testid="slider-current"]',
      )
    await mountWithTake(null)
    expect(overHandle().text()).toBe('0')

    await transposeHandle().trigger('keydown', { code: 'ArrowLeft' })
    await transposeHandle().trigger('keydown', { code: 'ArrowLeft' })

    expect(overHandle().text()).toBe('-2')
  })

  /* Past the limit the singer's own voice starts to sound rough; the cartoon
   * shifter is made for it */
  test.each([
    {
      transpose: OWN_VOICE_TRANSPOSE_LIMIT,
      isCartoonOn: false,
      isShown: false,
    },
    {
      transpose: OWN_VOICE_TRANSPOSE_LIMIT + 1,
      isCartoonOn: false,
      isShown: true,
    },
    {
      transpose: -OWN_VOICE_TRANSPOSE_LIMIT - 1,
      isCartoonOn: false,
      isShown: true,
    },
    {
      transpose: OWN_VOICE_TRANSPOSE_LIMIT + 1,
      isCartoonOn: true,
      isShown: false,
    },
  ])(
    'should point to Cartoon voice at $transpose semitones with cartoon $isCartoonOn: $isShown',
    async ({ transpose, isCartoonOn, isShown }) => {
      await mountWithTake(null)
      await wrapper.setProps({ transpose, isCartoonOn })

      expect(
        wrapper
          .get('[data-testid="effect-transpose-hint"]')
          .attributes('data-shown'),
      ).toBe(String(isShown))
    },
  )

  /* A heavier Voice retunes the pitch further down on top of the key */
  test.each([
    { voiceColour: -1, isShown: true },
    { voiceColour: 1, isShown: false },
  ])(
    'should count Voice $voiceColour into the key for the hint: $isShown',
    async ({ voiceColour, isShown }) => {
      await mountWithTake(null)
      await wrapper.setProps({
        transpose: OWN_VOICE_TRANSPOSE_LIMIT,
        voiceColour,
      })

      expect(
        wrapper
          .get('[data-testid="effect-transpose-hint"]')
          .attributes('data-shown'),
      ).toBe(String(isShown))
    },
  )

  test.each([
    { preset: 'chipmunk', isHigher: true },
    { preset: 'monster', isHigher: false },
  ])(
    'should move the key at once and turn Cartoon voice on for $preset',
    async ({ preset, isHigher }) => {
      await mountWithTake(null)

      await wrapper
        .get(`[data-testid="effects-key-${preset}"]`)
        .trigger('click')

      const [transpose] = wrapper.emitted('update:transpose')!.at(-1)!
      expect((transpose as number) > 0).toBe(isHigher)
      expect(wrapper.emitted('update:isCartoonOn')).toEqual([[true]])
    },
  )

  test.each([
    { button: 'effects-key-up', steps: '+3 semitones', expected: 3 },
    { button: 'effects-key-down', steps: '-3 semitones', expected: -3 },
  ])(
    'should step a semitone a tap with $button and render once for quick taps',
    async ({ button, steps, expected }) => {
      await mountWithTake(null)

      for (let tap = 0; tap < 3; tap++) {
        await wrapper.get(`[data-testid="${button}"]`).trigger('click')
      }
      expect(transposeSteps()).toBe(steps)
      expect(wrapper.emitted('update:transpose')).toBeUndefined()
      await vi.runAllTimersAsync()

      expect(wrapper.emitted('update:transpose')).toEqual([[expected]])
    },
  )

  test.each([
    { transpose: TRANSPOSE_MIN, canStepDown: false, canStepUp: true },
    { transpose: TRANSPOSE_MAX, canStepDown: true, canStepUp: false },
  ])(
    'should only offer the step back from the end at $transpose',
    async ({ transpose, canStepDown, canStepUp }) => {
      const isEnabled = (button: string) =>
        wrapper.get(`[data-testid="${button}"]`).attributes('disabled') ===
        undefined
      await mountWithTake(null)
      await wrapper.setProps({ transpose })

      expect(isEnabled('effects-key-down')).toBe(canStepDown)
      expect(isEnabled('effects-key-up')).toBe(canStepUp)
    },
  )

  /* The key is already the preset's, so only the waiting step would change it */
  test('should keep the preset when a step before it has not settled', async () => {
    await mountWithTake(null)
    await wrapper.get('[data-testid="effects-key-chipmunk"]').trigger('click')
    const [chipmunkKey] = wrapper.emitted('update:transpose')!.at(-1)!
    await wrapper.setProps({ transpose: chipmunkKey as number })
    await vi.runAllTimersAsync()
    const chipmunkSteps = transposeSteps()

    await wrapper.get('[data-testid="effects-key-up"]').trigger('click')
    await wrapper.get('[data-testid="effects-key-chipmunk"]').trigger('click')
    await vi.runAllTimersAsync()

    expect(transposeSteps()).toBe(chipmunkSteps)
    expect(wrapper.emitted('update:transpose')!.at(-1)).toEqual([chipmunkKey])
  })
})

describe('VoiceEffectsDisplay - fine tune', () => {
  const handle = () =>
    wrapper.get('[data-testid="effect-fine-tune"] [role="slider"]')
  const cents = () =>
    wrapper.get('[data-testid="effect-fine-tune-cents"]').text()
  const reference = () =>
    wrapper.get('[data-testid="effect-fine-tune-reference"]').text()
  const tap = (button: string) =>
    wrapper.get(`[data-testid="${button}"]`).trigger('click')

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([
    { fineTune: 0, shown: 'Normal', hz: '', spoken: 'Normal' },
    {
      fineTune: 1,
      shown: '+1 cent',
      hz: 'A4 ≈ 440 Hz',
      spoken: '+1 cent, A4 ≈ 440 Hz',
    },
    {
      fineTune: -32,
      shown: '-32 cents',
      hz: 'A4 ≈ 432 Hz',
      spoken: '-32 cents, A4 ≈ 432 Hz',
    },
  ])(
    'should show a fine tune of $fineTune as $shown, $hz',
    async ({ fineTune, shown, hz, spoken }) => {
      await mountWithTake(null)
      await wrapper.setProps({ fineTune })

      expect(cents()).toBe(shown)
      expect(reference()).toBe(hz)
      expect(handle().attributes('aria-valuetext')).toBe(spoken)
    },
  )

  test.each([
    { button: 'effects-fine-tune-up', shown: '+3 cents', expected: 3 },
    { button: 'effects-fine-tune-down', shown: '-3 cents', expected: -3 },
  ])(
    'should step a cent a tap with $button and render once for quick taps',
    async ({ button, shown, expected }) => {
      await mountWithTake(null)

      for (let count = 0; count < 3; count++) await tap(button)
      expect(cents()).toBe(shown)
      expect(wrapper.emitted('update:fineTune')).toBeUndefined()
      await vi.runAllTimersAsync()

      expect(wrapper.emitted('update:fineTune')).toEqual([[expected]])
    },
  )

  test.each([
    { fineTune: FINE_TUNE_MIN, canStepDown: false, canStepUp: true },
    { fineTune: FINE_TUNE_MAX, canStepDown: true, canStepUp: false },
  ])(
    'should only offer the step back from the end at $fineTune',
    async ({ fineTune, canStepDown, canStepUp }) => {
      const isEnabled = (button: string) =>
        wrapper.get(`[data-testid="${button}"]`).attributes('disabled') ===
        undefined
      await mountWithTake(null)
      await wrapper.setProps({ fineTune })

      expect(isEnabled('effects-fine-tune-down')).toBe(canStepDown)
      expect(isEnabled('effects-fine-tune-up')).toBe(canStepUp)
    },
  )

  test('should tune down to 432 Hz in one tap and leave the key alone', async () => {
    await mountWithTake(null)
    await wrapper.setProps({ transpose: 3, fineTune: 10 })

    await tap('effects-fine-tune-432')
    await vi.runAllTimersAsync()

    expect(wrapper.emitted('update:fineTune')).toEqual([[-32]])
    expect(wrapper.emitted('update:transpose')).toBeUndefined()
    expect(wrapper.emitted('update:isCartoonOn')).toBeUndefined()
  })

  /* A few cents can't be heard as rough, so the limit is the key's alone */
  test('should not point to Cartoon voice for a few cents past the limit', async () => {
    await mountWithTake(null)
    await wrapper.setProps({
      transpose: OWN_VOICE_TRANSPOSE_LIMIT,
      fineTune: 10,
    })

    expect(
      wrapper
        .get('[data-testid="effect-transpose-hint"]')
        .attributes('data-shown'),
    ).toBe('false')
  })
})

const NOTES_MAP_TOGGLE = '[data-testid="effects-notes-map-toggle"]'

/* One note, sung 20 cents flat and moved up to C4. happy-dom draws nothing, so
 * the empty track and lines are never read. */
const AUTOTUNE_MAP: AutotuneMap = {
  durationMs: TEN_SECONDS_MS,
  track: createPitchTrack({ samples: new Float32Array(), sampleRate: 1 }),
  sungMidi: new Float32Array(),
  targetMidi: new Float32Array(),
  autotuneNotes: [{ midi: 60, startMs: 3000, endMs: 4000, centsFromGrid: -20 }],
}

async function mountWithNotesMap(isAutotuneOn: boolean) {
  await mountWithTake({ startMs: 2000, endMs: 6000 })
  await wrapper.setProps({
    isAutotuneOn,
    isNotesMapOpen: true,
    notesMap: AUTOTUNE_MAP,
    notesMapStatus: 'ready',
    rendered: {
      blob: new Blob([], { type: 'audio/wav' }),
      mimeType: 'audio/wav',
    },
  })

  return wrapper.getComponent(MelodyMap)
}

describe('VoiceEffectsDisplay - notes map', () => {
  test('should start closed and ask to open when the singer opens it', async () => {
    await mountWithTake(null)
    const toggle = wrapper.get(NOTES_MAP_TOGGLE)

    expect(toggle.attributes('aria-expanded')).toBe('false')

    await toggle.trigger('click')

    expect(wrapper.emitted('update:isNotesMapOpen')).toEqual([[true]])
  })

  test('should show how far off each note was with autotune on or off', async () => {
    const map = await mountWithNotesMap(false)

    expect(map.props('notes')).toEqual(AUTOTUNE_MAP.autotuneNotes)

    await wrapper.setProps({ isAutotuneOn: true })

    expect(map.props('notes')).toEqual(AUTOTUNE_MAP.autotuneNotes)
  })

  test('should show where autotune moves the voice only with autotune on', async () => {
    const map = await mountWithNotesMap(false)

    expect(map.props('targetLine')).toBeNull()

    await wrapper.setProps({ isAutotuneOn: true })

    expect(map.props('targetLine')).toBe(AUTOTUNE_MAP.targetMidi)
  })

  test('should label a note with what was sung, and what autotune makes of it only with autotune on', async () => {
    const map = await mountWithNotesMap(false)

    expect(map.props('noteLabel')!(AUTOTUNE_MAP.autotuneNotes[0])).toBe(
      'Note: C4 -20¢',
    )

    await wrapper.setProps({ isAutotuneOn: true })

    expect(map.props('noteLabel')!(AUTOTUNE_MAP.autotuneNotes[0])).toBe(
      'Note: C4 -20¢\nAutotune: C4',
    )
  })

  test('should name the notes in the key the take is moved to', async () => {
    const map = await mountWithNotesMap(true)

    await wrapper.setProps({ transpose: 2 })

    expect(map.props('labelShift')).toBe(2)
    expect(map.props('noteLabel')!(AUTOTUNE_MAP.autotuneNotes[0])).toBe(
      'Note: D4 -20¢\nAutotune: D4',
    )
  })

  test('should place the playhead in the whole take, from the start of the part kept', async () => {
    const map = await mountWithNotesMap(true)

    wrapper.getComponent(TakePlayer).vm.$emit('playheadChange', 1000)
    await wrapper.vm.$nextTick()

    expect(map.props('playheadMs')).toBe(3000)
  })

  /* A second of a version at half speed is half a second of the take */
  test('should place the playhead by the speed of the version playing', async () => {
    const map = await mountWithNotesMap(true)
    await wrapper.setProps({
      speed: 50,
      rendered: {
        blob: new Blob([], { type: 'audio/wav' }),
        mimeType: 'audio/wav',
        startMs: 2000,
        speed: 0.5,
      },
    })

    wrapper.getComponent(TakePlayer).vm.$emit('playheadChange', 1000)
    await wrapper.vm.$nextTick()

    expect(map.props('playheadMs')).toBe(2500)
  })

  /* 1 s into the part kept is 2 s into the version at half speed, which the
   * playhead reads back as the same moment of the take */
  test('should seek to the moment of the take picked in a version at half speed', async () => {
    const map = await mountWithNotesMap(true)
    await wrapper.setProps({
      rendered: {
        blob: new Blob([], { type: 'audio/wav' }),
        mimeType: 'audio/wav',
        startMs: 2000,
        speed: 0.5,
      },
    })

    map.vm.$emit('seek', 3000)
    await wrapper.vm.$nextTick()

    expect(map.props('playheadMs')).toBe(3000)
  })
})

describe('VoiceEffectsDisplay - speed', () => {
  const readout = () => wrapper.get('[data-testid="effect-speed-readout"]')

  test('should read the speed as a multiple of the speed sung', async () => {
    await mountWithTake(null)

    expect(readout().text()).toBe('1×')

    await wrapper.setProps({ speed: 75 })

    expect(readout().text()).toBe('0.75×')
  })
})

describe('VoiceEffectsDisplay - volume before recording', () => {
  const VOLUME_BAR = '[data-testid="volume-bar"]'

  test('should show the volume only while See my voice is on', async () => {
    const { isPreviewEnabled } = useSettings()
    isPreviewEnabled.value = true
    mountDisplay()
    await wrapper.setProps({ previewLevel: { rms: 0.05, peak: 0.2 } })

    expect(wrapper.find(VOLUME_BAR).exists()).toBe(true)

    isPreviewEnabled.value = false
    await nextTick()

    expect(wrapper.find(VOLUME_BAR).exists()).toBe(false)
  })
})
