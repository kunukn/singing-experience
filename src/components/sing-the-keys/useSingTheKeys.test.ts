import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type Mock,
} from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { TONE_MODE_RELEASE_S } from '@/composables/toneEngine'
import { createMockToneEngine } from '@/composables/toneEngine.mock'
import { midiToFrequency } from '@/utils/noteUtils'
import type { Song } from './singTheKeysSongs'
import {
  ENDING_GLIDE_MS,
  DEFAULT_LOOKAHEAD_MS,
  SCORE_LAG_MS,
} from './singTheKeysTimeline'
import { useSingTheKeys } from './useSingTheKeys'

const C4 = 60

/* Three notes at bpm 100 (600 ms beat): 600 + 300 + rest 300 + 1200 = 2400 ms. */
const song: Song = {
  id: 'twinkle',
  difficulty: 'easy',
  bpm: 100,
  meter: { pulseBeats: 1, pulsesPerBar: 4, pickupBeats: 0 },
  notes: [
    { midiOffset: 0, beats: 1 },
    { midiOffset: 7, beats: 0.5, restAfterBeats: 0.5 },
    { midiOffset: 4, beats: 2 },
  ],
}

/* The mock engine's virtual clock starts at 0, so with SCHEDULE_AHEAD_S the
 * lead-in begins at 0.05 s and the first note lands at 3.05 s. */
const TONE_START_S = 0.05
const SONG_START_S = TONE_START_S + DEFAULT_LOOKAHEAD_MS / 1000

/* useMachine starts its actor in onMounted, so the composable has to live in a
 * mounted component for the phase to move. */
function createGame(
  nowS = { value: 0 },
  isMetronomeEnabled = ref(false),
  lookaheadMs = ref(DEFAULT_LOOKAHEAD_MS),
) {
  /* One clock for both: the mock has no look-ahead between them. */
  const engine = createMockToneEngine({
    getNow: vi.fn(() => nowS.value),
    getImmediate: vi.fn(() => nowS.value),
  })
  let game!: ReturnType<typeof useSingTheKeys>
  mount(
    defineComponent({
      setup() {
        game = useSingTheKeys({
          toneEngine: engine,
          isMetronomeEnabled,
          lookaheadMs,
        })

        return () => null
      },
    }),
  )

  return { engine, game, nowS, isMetronomeEnabled }
}

/* Moves the audio clock and the timers forward together in 50 ms frames,
 * inside the guide's look-ahead, so every note is queued on time as it would
 * be in a browser. The mock's scheduleDraw fires on the timers. */
async function stepClockTo(nowS: { value: number }, targetS: number) {
  while (nowS.value < targetS) {
    const stepS = Math.min(0.05, targetS - nowS.value)
    nowS.value += stepS
    vi.advanceTimersByTime(stepS * 1000)
    await nextTick()
  }
}

function startParams(isMelodyGuideEnabled = true) {
  return {
    song,
    tonicMidi: C4,
    speed: 1,
    isMelodyGuideEnabled,
    hasLeadIn: true,
  }
}

describe('useSingTheKeys', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should schedule one guide tone per note when the guide is on', async () => {
    const { engine, game, nowS } = createGame()

    await game.start(startParams(true))
    /* Queued a frame at a time, so nothing yet during the lead-in. */
    expect(engine.playToneAt).not.toHaveBeenCalled()

    await stepClockTo(nowS, SONG_START_S + 2.4)

    expect(engine.playToneAt).toHaveBeenCalledTimes(3)
    expect(engine.playToneAt).toHaveBeenNthCalledWith(
      1,
      midiToFrequency(60),
      expect.closeTo(0.6 * 0.92, 5),
      expect.closeTo(SONG_START_S, 5),
    )
    expect(engine.playToneAt).toHaveBeenNthCalledWith(
      3,
      midiToFrequency(64),
      expect.closeTo(1.2 * 0.92, 5),
      expect.closeTo(SONG_START_S + 1.2, 5),
    )
  })

  test('should stay silent when the guide is off', async () => {
    const { engine, game, nowS } = createGame()

    await game.start(startParams(false))
    await stepClockTo(nowS, SONG_START_S + 2.4)

    expect(engine.playToneAt).not.toHaveBeenCalled()
  })

  test('should play the notes after a mid-song sound change in the new sound', async () => {
    const { engine, game, nowS } = createGame()
    const modes: string[] = []
    vi.mocked(engine.playToneAt).mockImplementation(() => {
      modes.push(engine.toneMode.value)
    })

    await game.start(startParams(true))
    /* Into the first note (0–600 ms), before the second is queued. */
    await stepClockTo(nowS, SONG_START_S + 0.3)
    engine.setToneMode('flute')
    await stepClockTo(nowS, SONG_START_S + 2.4)

    expect(modes).toEqual(['keyboard', 'flute', 'flute'])
  })

  test('should skip guide notes the clock has already passed', async () => {
    const { engine, game, nowS } = createGame()

    await game.start(startParams(true))
    /* A frame that comes only after the first two notes are due, as in a tab
     * back from the background: only the third (1200 ms) still lies ahead. */
    nowS.value = SONG_START_S + 1.15
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(engine.playToneAt).toHaveBeenCalledTimes(1)
    expect(engine.playToneAt).toHaveBeenCalledWith(
      midiToFrequency(64),
      expect.any(Number),
      expect.closeTo(SONG_START_S + 1.2, 5),
    )
  })

  test('should start in the lead-in and track the audio clock each frame', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams())
    expect(game.isPlaying.value).toBe(true)
    /* The clock is still SCHEDULE_AHEAD_S short of the lead-in's start. */
    expect(game.elapsedMs.value).toBeCloseTo(
      -DEFAULT_LOOKAHEAD_MS - TONE_START_S * 1000,
      5,
    )
    expect(game.activeNoteIndex.value).toBeNull()

    nowS.value = SONG_START_S + 0.7
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.elapsedMs.value).toBeCloseTo(700, 5)
    expect(game.activeNoteIndex.value).toBe(1)
  })

  test('should score each note the score lag later than it is shown', async () => {
    const { game, nowS } = createGame()
    /* The second note starts at 600 ms; the samples sit 10 ms either side of
     * the moment the scorer catches up with it. */
    const scoredFromMs = 600 + SCORE_LAG_MS

    await game.start(startParams())
    /* Into the second note, but the pitch arriving now was sung to the first. */
    nowS.value = SONG_START_S + (scoredFromMs - 10) / 1000
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.activeNoteIndex.value).toBe(1)
    expect(game.scoredNoteIndex.value).toBe(0)

    nowS.value = SONG_START_S + (scoredFromMs + 10) / 1000
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.scoredNoteIndex.value).toBe(1)
  })

  test('should play the first note at once when there is no lead-in', async () => {
    const { engine, game, nowS } = createGame()

    await game.start({ ...startParams(true), hasLeadIn: false })

    /* Only SCHEDULE_AHEAD_S stands between Start and the first tone. */
    expect(engine.playToneAt).toHaveBeenNthCalledWith(
      1,
      midiToFrequency(60),
      expect.closeTo(0.6 * 0.92, 5),
      expect.closeTo(TONE_START_S, 5),
    )
    expect(game.elapsedMs.value).toBeCloseTo(-TONE_START_S * 1000, 5)

    nowS.value = TONE_START_S + 0.7
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.elapsedMs.value).toBeCloseTo(700, 5)
    expect(game.activeNoteIndex.value).toBe(1)
  })

  test("should lead in and end on a taller lane's longer look-ahead", async () => {
    const { game } = createGame({ value: 0 }, ref(false), ref(4500))

    /* Half speed: a 4.8 s song, longer than the 4.5 s lane. */
    await game.start({ ...startParams(), speed: 0.5 })

    expect(game.elapsedMs.value).toBeCloseTo(-4500 - TONE_START_S * 1000, 5)
    expect(game.laneScrollMaxMs.value).toBe(4800 - 4500)
  })

  test('should keep the lane on the clock through the last note', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams())
    /* The last note starts at 1200 ms and is still being sung at 1800. */
    nowS.value = SONG_START_S + 1.8
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.elapsedMs.value).toBeCloseTo(1800, 5)
    expect(game.laneElapsedMs.value).toBeCloseTo(1800, 5)
  })

  test('should run the song on the speaker clock, behind the output latency', async () => {
    const nowS = { value: 0 }
    const outputLatencyS = 0.2
    const engine = createMockToneEngine({
      getNow: vi.fn(() => nowS.value),
      getImmediate: vi.fn(() => nowS.value),
      getOutputLatency: vi.fn(() => outputLatencyS),
    })
    let game!: ReturnType<typeof useSingTheKeys>
    mount(
      defineComponent({
        setup() {
          game = useSingTheKeys({ toneEngine: engine })

          return () => null
        },
      }),
    )

    await game.start(startParams())
    await stepClockTo(nowS, SONG_START_S + 1 + outputLatencyS)

    /* Guide tones are still scheduled on the audio clock; only the clock the
     * lane and scorer read waits for the speaker. */
    expect(engine.playToneAt).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      SONG_START_S,
    )
    expect(game.elapsedMs.value).toBeCloseTo(1000, 5)

    /* The run ends once the last note has been heard, not rendered. */
    await stepClockTo(nowS, SONG_START_S + 2.4)

    expect(game.isDone.value).toBe(false)
  })

  test('should fall on while the last guide tone rings, then glide back to the ending', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams(true))
    nowS.value = SONG_START_S + 2.4
    vi.advanceTimersByTime((SONG_START_S + 2.4) * 1000 + 1)
    await nextTick()

    expect(game.isDone.value).toBe(true)
    expect(game.isShowingEnding.value).toBe(true)
    expect(game.isEndingSettled.value).toBe(false)
    expect(game.activeNoteIndex.value).toBeNull()

    /* The last tone ends at 1200 + 1200 × 0.92 = 2304 ms, and the sound stops
     * once the mock's keyboard mode has released after it. */
    const fallEndMs = 1200 + 1200 * 0.92 + TONE_MODE_RELEASE_S.keyboard * 1000
    /* Halfway between the song's end (2400 ms) and the last of the sound. */
    const stillFallingMs = (2400 + fallEndMs) / 2
    nowS.value = SONG_START_S + stillFallingMs / 1000
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.laneElapsedMs.value).toBeCloseTo(stillFallingMs, 5)
    /* The scorer's clock stays on the finish. */
    expect(game.elapsedMs.value).toBeCloseTo(2400, 5)

    nowS.value = SONG_START_S + (fallEndMs + ENDING_GLIDE_MS / 2) / 1000
    vi.advanceTimersByTime(20)
    await nextTick()

    expect(game.laneElapsedMs.value).toBeGreaterThan(0)
    expect(game.laneElapsedMs.value).toBeLessThan(fallEndMs)
    expect(game.isEndingSettled.value).toBe(false)

    nowS.value = SONG_START_S + (fallEndMs + ENDING_GLIDE_MS) / 1000 + 0.05
    vi.advanceTimersByTime(20)
    await nextTick()

    /* A song shorter than the lane settles on its opening. */
    expect(game.laneElapsedMs.value).toBe(0)
    expect(game.isEndingSettled.value).toBe(true)
  })

  test('should glide back as soon as the song ends when the guide is off', async () => {
    const { game, nowS } = createGame()

    /* Half speed doubles the 2.4 s song to 4.8 s, longer than the lane. */
    await game.start({ ...startParams(false), speed: 0.5 })
    nowS.value = SONG_START_S + 4.8
    vi.advanceTimersByTime((SONG_START_S + 4.8) * 1000 + 1)
    await nextTick()

    expect(game.laneElapsedMs.value).toBeCloseTo(4800, 5)

    nowS.value = SONG_START_S + 4.8 + ENDING_GLIDE_MS / 1000 + 0.05
    vi.advanceTimersByTime(20)
    await nextTick()

    /* The last look-ahead of the song fills the lane. */
    expect(game.laneElapsedMs.value).toBe(4800 - DEFAULT_LOOKAHEAD_MS)
    expect(game.isEndingSettled.value).toBe(true)
  })

  test('should drop the glide when a setting changes mid-way', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams(false))
    nowS.value = SONG_START_S + 2.4
    vi.advanceTimersByTime((SONG_START_S + 2.4) * 1000 + 1)
    nowS.value = SONG_START_S + 2.6
    vi.advanceTimersByTime(20)
    game.preview(song, C4, 1)

    nowS.value = SONG_START_S + 5
    vi.advanceTimersByTime(100)
    await nextTick()

    expect(game.laneElapsedMs.value).toBe(0)
    expect(game.isEndingSettled.value).toBe(false)
  })

  test('should go back to the opening preview after the ending', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams())
    nowS.value = SONG_START_S + 2.4
    vi.advanceTimersByTime((SONG_START_S + 2.4) * 1000 + 1)
    await nextTick()
    game.preview(song, C4, 1)

    expect(game.elapsedMs.value).toBe(0)
    expect(game.laneElapsedMs.value).toBe(0)
    expect(game.isShowingEnding.value).toBe(false)
  })

  test('should cancel scheduled audio and return to idle on stop', async () => {
    const { engine, game } = createGame()

    await game.start(startParams())
    const cancelScheduled = engine.cancelScheduled as Mock
    cancelScheduled.mockClear()
    game.stop()

    expect(cancelScheduled).toHaveBeenCalledTimes(1)
    expect(game.isIdle.value).toBe(true)
    expect(game.elapsedMs.value).toBe(0)
  })

  test('should expose note durations for the scorer', async () => {
    const { game } = createGame()

    game.preview(song, C4, 1)

    expect(game.noteDurationsMs.value).toEqual([600, 300, 1200])
    expect(game.isIdle.value).toBe(true)
  })
})

/* The song has a beat line every 600 ms, from −3000 (the lead-in) to 2400 (its
 * end). Each is queued once the clock is within 100 ms of it; one animation
 * frame (20 ms of fake time) runs the check. */
describe('useSingTheKeys - metronome', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('should play no ticks when the metronome is off', async () => {
    const { engine, game, nowS } = createGame()

    await game.start(startParams(false))
    nowS.value = SONG_START_S + 0.55
    vi.advanceTimersByTime(20)

    expect(engine.playTickAt).not.toHaveBeenCalled()
  })

  test('should tick on each lead-in beat line as the clock reaches it', async () => {
    const { engine, game, nowS } = createGame({ value: 0 }, ref(true))

    await game.start(startParams(false))

    /* The lead-in's first line is due at once. */
    expect(engine.playTickAt).toHaveBeenCalledTimes(1)
    expect(engine.playTickAt).toHaveBeenNthCalledWith(
      1,
      expect.closeTo(TONE_START_S, 5),
    )

    nowS.value = TONE_START_S + 0.55
    vi.advanceTimersByTime(20)

    expect(engine.playTickAt).toHaveBeenCalledTimes(2)
    expect(engine.playTickAt).toHaveBeenNthCalledWith(
      2,
      expect.closeTo(TONE_START_S + 0.6, 5),
    )
  })

  test('should skip the beat lines before the start in a run without lead-in', async () => {
    const { engine, game } = createGame({ value: 0 }, ref(true))

    await game.start({ ...startParams(true), hasLeadIn: false })

    /* Only the line under the first note; the five lead-in lines are past. */
    expect(engine.playTickAt).toHaveBeenCalledTimes(1)
    expect(engine.playTickAt).toHaveBeenCalledWith(
      expect.closeTo(TONE_START_S, 5),
    )
  })

  test('should start and stop ticking when toggled mid-run', async () => {
    const { engine, game, nowS, isMetronomeEnabled } = createGame()

    await game.start(startParams(false))
    nowS.value = TONE_START_S + 0.55
    vi.advanceTimersByTime(20)
    expect(engine.playTickAt).not.toHaveBeenCalled()

    isMetronomeEnabled.value = true
    nowS.value = TONE_START_S + 1.15
    vi.advanceTimersByTime(20)

    /* It joins at the next line, not at the ones that passed while off. */
    expect(engine.playTickAt).toHaveBeenCalledTimes(1)
    expect(engine.playTickAt).toHaveBeenCalledWith(
      expect.closeTo(TONE_START_S + 1.2, 5),
    )

    isMetronomeEnabled.value = false
    nowS.value = TONE_START_S + 1.75
    vi.advanceTimersByTime(20)

    expect(engine.playTickAt).toHaveBeenCalledTimes(1)
  })

  test('should flag the tick as sounding for 150 ms from when it starts', async () => {
    const { game, nowS } = createGame({ value: 0 }, ref(true))

    await game.start(startParams(false))
    expect(game.isMetronomeSounding.value).toBe(false)

    /* The first tick is at TONE_START_S. */
    nowS.value = TONE_START_S + 0.1
    vi.advanceTimersByTime(20)
    expect(game.isMetronomeSounding.value).toBe(true)

    nowS.value = TONE_START_S + 0.3
    vi.advanceTimersByTime(20)
    expect(game.isMetronomeSounding.value).toBe(false)
  })

  test('should never flag a tick while the metronome is off', async () => {
    const { game, nowS } = createGame()

    await game.start(startParams(false))
    nowS.value = TONE_START_S + 0.1
    vi.advanceTimersByTime(20)

    expect(game.isMetronomeSounding.value).toBe(false)
  })

  test('should drop the flag on stop', async () => {
    const { game, nowS } = createGame({ value: 0 }, ref(true))

    await game.start(startParams(false))
    nowS.value = TONE_START_S + 0.1
    vi.advanceTimersByTime(20)
    game.stop()

    expect(game.isMetronomeSounding.value).toBe(false)
  })

  test('should not tick on the closing line at the end of the song', async () => {
    const { engine, game, nowS } = createGame({ value: 0 }, ref(true))

    await game.start({ ...startParams(false), hasLeadIn: false })
    nowS.value = TONE_START_S + 1.75
    vi.advanceTimersByTime(20)

    /* The last line inside the song, at 1800 ms, still sounds. */
    expect(engine.playTickAt).toHaveBeenLastCalledWith(
      expect.closeTo(TONE_START_S + 1.8, 5),
    )
    const callsBeforeEnd = (engine.playTickAt as Mock).mock.calls.length

    nowS.value = TONE_START_S + 2.35
    vi.advanceTimersByTime(20)

    expect(engine.playTickAt).toHaveBeenCalledTimes(callsBeforeEnd)
  })
})

/* Half speed doubles the 2.4 s song to 4.8 s: 1.8 s more than the lane shows. */
describe('useSingTheKeys - lane scroll', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test.each([
    { ms: 1000, expected: 1000 },
    { ms: -500, expected: 0 },
    { ms: 9000, expected: 1800 },
  ])(
    'should scroll the preview to $expected ms for $ms',
    ({ ms, expected }) => {
      const { game } = createGame()
      game.preview(song, C4, 0.5)

      game.scrollLaneTo(ms)

      expect(game.laneScrollMaxMs.value).toBe(1800)
      expect(game.laneElapsedMs.value).toBe(expected)
      /* Only the lane moves; the scorer's clock stays put. */
      expect(game.elapsedMs.value).toBe(0)
    },
  )

  test('should not scroll a song that fits the lane', () => {
    const { game } = createGame()
    game.preview(song, C4, 1)

    game.scrollLaneTo(1000)

    expect(game.laneElapsedMs.value).toBe(0)
  })

  test('should go back to the opening when a setting changes', () => {
    const { game } = createGame()
    game.preview(song, C4, 0.5)
    game.scrollLaneTo(1000)

    game.preview(song, C4, 0.5)

    expect(game.laneElapsedMs.value).toBe(0)
  })

  test('should not scroll during a run', async () => {
    const { game } = createGame()
    await game.start({ ...startParams(), speed: 0.5 })
    const laneMs = game.laneElapsedMs.value

    game.scrollLaneTo(1000)

    expect(game.canScrollLane.value).toBe(false)
    expect(game.laneElapsedMs.value).toBe(laneMs)
  })

  test('should scroll the result only once the ending glide has landed', async () => {
    const { game, nowS } = createGame()
    await game.start({ ...startParams(false), speed: 0.5 })
    nowS.value = SONG_START_S + 4.8
    vi.advanceTimersByTime((SONG_START_S + 4.8) * 1000 + 1)
    await nextTick()

    game.scrollLaneTo(0)

    expect(game.canScrollLane.value).toBe(false)
    expect(game.laneElapsedMs.value).toBeCloseTo(4800, 5)

    nowS.value = SONG_START_S + 4.8 + ENDING_GLIDE_MS / 1000 + 0.05
    vi.advanceTimersByTime(20)
    await nextTick()
    game.scrollLaneTo(0)

    expect(game.canScrollLane.value).toBe(true)
    expect(game.laneElapsedMs.value).toBe(0)
    expect(game.elapsedMs.value).toBeCloseTo(4800, 5)
  })
})
