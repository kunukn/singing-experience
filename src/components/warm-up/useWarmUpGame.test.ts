// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { h } from 'vue'
import type { NoteInfo } from '@/utils/noteUtils'
import { frequencyToNote, midiToFrequency } from '@/utils/noteUtils'
import {
  startOffsetForMidi,
  useWarmUpGame,
  WARM_UP_START_TONE_OPTIONS,
} from './useWarmUpGame'

/* The game plays its reference phrase on the default engine */
vi.mock('@/composables/toneEngine', async () => {
  const { createMockToneEngine } = await import('@/composables/toneEngine.mock')

  return { defaultToneEngine: createMockToneEngine() }
})

function startToneFor(midi: number) {
  const { offset, isClamped } = startOffsetForMidi(midi)
  const option = WARM_UP_START_TONE_OPTIONS.find(
    (startTone) => startTone.offset === offset,
  )

  return { label: option?.label, isClamped }
}

describe('startOffsetForMidi', () => {
  test('should pick the start tone the singer held', () => {
    expect(startToneFor(48)).toEqual({ label: 'C3', isClamped: false })
    expect(startToneFor(40)).toEqual({ label: 'E2', isClamped: false })
    expect(startToneFor(67)).toEqual({ label: 'G4', isClamped: false })
  })

  test('should take the nearest start tone for a note past the list', () => {
    expect(startToneFor(39)).toEqual({ label: 'E2', isClamped: true })
    expect(startToneFor(68)).toEqual({ label: 'G4', isClamped: true })
  })
})

describe('useWarmUpGame', () => {
  const HOLD_DURATION_MS = 100
  /* Longer than the start delay, the reference phrase and the deaf period
   * after it, together */
  const UNTIL_LISTENING_MS = 5000

  let unmountGame: (() => void) | null = null

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    unmountGame?.()
    unmountGame = null
    vi.useRealTimers()
  })

  function mountGame() {
    const frequency = ref<number | null>(null)
    const noteInfo = ref<NoteInfo | null>(null)
    const isListening = ref(false)
    const isClean = ref(false)
    const isMicDenied = ref(false)

    let game!: ReturnType<typeof useWarmUpGame>
    const wrapper = mount({
      setup() {
        game = useWarmUpGame({
          holdDurationMs: HOLD_DURATION_MS,
          pitchDetection: {
            frequency,
            noteInfo,
            isListening,
            isClean,
            clarity: ref(0),
            error: ref(null),
            /* A denied mic resolves without listening, like the real one */
            start: async () => {
              isListening.value = !isMicDenied.value

              return isListening.value
            },
            stop: () => {
              isListening.value = false
              frequency.value = null
              noteInfo.value = null
              isClean.value = false
            },
          },
        })

        return () => h('div')
      },
    })
    unmountGame = () => wrapper.unmount()

    async function singPhrase() {
      await vi.advanceTimersByTimeAsync(UNTIL_LISTENING_MS)
      for (const midi of game.phraseNotesMidi.value) {
        frequency.value = midiToFrequency(midi)
        noteInfo.value = frequencyToNote(frequency.value)
        isClean.value = true
        await vi.advanceTimersByTimeAsync(HOLD_DURATION_MS + 50)
      }
    }

    return { game, isMicDenied, singPhrase }
  }

  async function mountCompletedGame() {
    const mounted = mountGame()
    mounted.game.setPattern('octaveLeap')
    mounted.game.setSequenceCount(2)
    await mounted.game.start()
    await mounted.singPhrase()
    await mounted.singPhrase()
    expect(mounted.game.phase.value).toBe('complete')

    return mounted
  }

  test('should replay a fresh round from complete without passing through idle', async () => {
    const { game, singPhrase } = await mountCompletedGame()

    const phases: string[] = []
    const stopWatching = watch(game.phase, (phase) => phases.push(phase), {
      flush: 'sync',
    })
    await game.start()
    stopWatching()

    expect(phases).toEqual(['playingReference'])
    expect(game.isComplete.value).toBe(false)
    expect(game.currentTranspositionIndex.value).toBe(0)
    expect(game.currentNoteIndex.value).toBe(0)
    expect(game.elapsedMs.value).toBe(0)

    /* Same settings, and the round can be sung to the end again */
    await singPhrase()
    expect(game.phase.value).not.toBe('complete')
    await singPhrase()
    expect(game.phase.value).toBe('complete')
  })

  test('should stay on the start screen when the mic is denied', async () => {
    const { game, isMicDenied } = mountGame()
    isMicDenied.value = true

    await game.start()

    expect(game.phase.value).toBe('idle')
  })

  test('should keep the finished round on screen when the mic is denied on replay', async () => {
    const { game, isMicDenied } = await mountCompletedGame()
    const finishedMs = game.elapsedMs.value
    isMicDenied.value = true

    await game.start()

    expect(game.phase.value).toBe('complete')
    expect(game.isComplete.value).toBe(true)
    expect(game.elapsedMs.value).toBe(finishedMs)
  })
})
