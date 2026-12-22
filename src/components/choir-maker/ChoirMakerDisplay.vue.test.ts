// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import { SPEED_AS_SUNG } from '@/components/voice-effects/voiceEffects'
import { DEFAULT_PREVIEW_ENABLED, useSettings } from '@/composables/useSettings'
import en from '@/locales/en.json'
import { CHOIR_MAKER_TEMPO, NO_BEAT } from './beat'
import { DEFAULT_MIX_ROOM } from './mixRoom'
import { DEFAULT_TRACK_SETTINGS, type Track, MAX_TRACKS } from './tracks'
import type { BeatPreview } from '@/composables/useBeatPreview'
import type { TracksPlayer } from './useTracksPlayer'
import ChoirMakerDisplay from './ChoirMakerDisplay.vue'

const noTracks = Array.from({ length: MAX_TRACKS }, () => null)

const createTrack = (): Track => ({
  ...DEFAULT_TRACK_SETTINGS,
  take: {
    blob: new Blob(['take']),
    mimeType: 'audio/wav',
    recordedAt: new Date(),
    stopReason: 'user',
    hasAutoGain: false,
    source: 'recorded',
  },
})

const createPlayer = (
  isReading: boolean,
  soloSlot: number | null,
  isChangingKey = false,
): TracksPlayer => ({
  sounds: computed(() => noTracks),
  failures: computed(() => noTracks),
  changingSlots: computed(() => noTracks.map(() => isChangingKey)),
  isReading: computed(() => isReading),
  mixTracks: computed(() => noTracks),
  played: computed(() => ({ speed: 1, tracks: noTracks })),
  isChangingSpeed: ref(false),
  hasSpeedFailed: ref(false),
  isPlaying: ref(soloSlot !== null),
  positionMs: ref(0),
  endMs: computed(() => 0),
  soloSlot: ref(soloSlot),
  play: () => {},
  playOnly: () => {},
  pause: () => {},
  seekTo: () => {},
})

const createBeatPreview = (): BeatPreview => ({
  isPlaying: ref(false),
  beat: ref(null),
  start: vi.fn(),
  stop: vi.fn(),
})

function mountDisplay({
  tracks = noTracks as (Track | null)[],
  isReading = false,
  isRestoring = false,
  shouldHearTracks = true,
  bpm = NO_BEAT as number,
  shouldHearBeat = false,
  soloSlot = null as number | null,
  isChangingKey = false,
  player = createPlayer(isReading, soloSlot, isChangingKey),
  beatPreview = createBeatPreview(),
}) {
  return mount(ChoirMakerDisplay, {
    props: {
      tracks,
      player,
      beatPreview,
      isRestoring,
      shouldHearTracks,
      bpm,
      shouldHearBeat,
      isChartOpen: false,
      ...DEFAULT_MIX_ROOM,
      speed: SPEED_AS_SUNG,
    },
    global: {
      plugins: [
        createPinia(),
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
        PrimeVue,
      ],
    },
  })
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  localStorage.clear()
  useSettings().isPreviewEnabled.value = DEFAULT_PREVIEW_ENABLED
})

describe('ChoirMakerDisplay - when Record is ready', () => {
  test.each([
    { given: 'nothing is loading', state: {}, isReady: true },
    {
      given: 'saved tracks are still coming in',
      state: { isRestoring: true },
      isReady: false,
    },
    {
      given: 'a track to sing along to is still being read',
      state: { isReading: true },
      isReady: false,
    },
    {
      given: 'a track to sing along to is still changing key',
      state: { isChangingKey: true },
      isReady: false,
    },
    {
      given: 'the track being read will not be heard anyway',
      state: { isReading: true, shouldHearTracks: false },
      isReady: true,
    },
  ])('should be $isReady when $given', ({ state, isReady }) => {
    const button = mountDisplay(state).get('[data-testid="track-record"]')

    expect(button.attributes('disabled') === undefined).toBe(isReady)
  })
})

/* The panel opens outside the wrapper, straight in the body */
const inPanel = <T extends HTMLElement>(testId: string) =>
  document.querySelector<T>(`[data-testid="${testId}"]`)!

describe('ChoirMakerDisplay - the tempo', () => {
  const openTempo = (wrapper: ReturnType<typeof mountDisplay>) =>
    wrapper.get('[data-testid="tempo-picker"]').trigger('click')

  test.each([
    { given: 'nothing is recorded', state: {}, isLocked: false },
    /* They were recorded to a tempo that isn't known yet */
    {
      given: 'saved tracks are coming in',
      state: { isRestoring: true },
      isLocked: true,
    },
    {
      given: 'there is a track',
      state: { tracks: [createTrack(), ...noTracks.slice(1)] },
      isLocked: true,
    },
  ])('should be locked: $isLocked when $given', async ({ state, isLocked }) => {
    await openTempo(
      mountDisplay({ ...state, bpm: CHOIR_MAKER_TEMPO.defaultBpm }),
    )

    expect(inPanel<HTMLButtonElement>('tempo-faster').disabled).toBe(isLocked)
    expect(inPanel<HTMLButtonElement>('tempo-listen').disabled).toBe(false)
  })

  test('should pause the tracks to let the beat be heard', async () => {
    const pause = vi.fn()
    const beatPreview = createBeatPreview()
    await openTempo(
      mountDisplay({
        bpm: CHOIR_MAKER_TEMPO.defaultBpm,
        player: { ...createPlayer(false, null), isPlaying: ref(true), pause },
        beatPreview,
      }),
    )

    inPanel('tempo-listen').click()

    expect(pause).toHaveBeenCalledOnce()
    expect(beatPreview.start).toHaveBeenCalledOnce()
  })
})

describe('ChoirMakerDisplay - which tracks are shown', () => {
  const recorded = (...numbers: number[]) =>
    noTracks.map((_, slot) =>
      numbers.includes(slot + 1) ? createTrack() : null,
    )
  const all = noTracks.map((_, slot) => slot + 1)

  test.each([
    { given: 'nothing is recorded', tracks: recorded(), shown: [1] },
    { given: 'two are recorded', tracks: recorded(1, 2), shown: [1, 2, 3] },
    {
      given: 'one in the middle was removed',
      tracks: recorded(1, 3),
      shown: [1, 2, 3],
    },
    {
      given: 'only a later one is left',
      tracks: recorded(3),
      shown: [1, 3],
    },
    { given: 'all are recorded', tracks: recorded(...all), shown: all },
  ])('should be $shown when $given', ({ tracks, shown }) => {
    const rows = mountDisplay({ tracks }).findAll('[role="group"]')

    expect(rows.map((row) => row.attributes('aria-label'))).toEqual(
      shown.map((number) => `Track ${number}`),
    )
  })
})

describe('ChoirMakerDisplay - the headphones hint', () => {
  const tracks = [createTrack(), ...noTracks.slice(1)]
  const bpm = CHOIR_MAKER_TEMPO.defaultBpm

  test.each([
    { given: 'there is no track to hear yet', state: {}, isShown: false },
    { given: 'a track will play along', state: { tracks }, isShown: true },
    {
      given: 'the tracks are not to be heard',
      state: { tracks, shouldHearTracks: false },
      isShown: false,
    },
    {
      given: 'the beat plays on through a first take',
      state: { bpm, shouldHearBeat: true },
      isShown: true,
    },
    {
      given: 'the beat only counts in',
      state: { bpm, shouldHearBeat: false },
      isShown: false,
    },
  ])('should be shown: $isShown when $given', ({ state, isShown }) => {
    const hint = mountDisplay(state).get(
      '[data-testid="choir-maker-headphones"]',
    )

    expect(hint.attributes('data-visible')).toBe(String(isShown))
  })
})

describe('ChoirMakerDisplay - one track playing alone', () => {
  test('should offer Pause on that track and Play for all of them', () => {
    const wrapper = mountDisplay({
      tracks: [createTrack(), createTrack(), ...noTracks.slice(2)],
      soloSlot: 1,
    })
    const labelOf = (selector: string) =>
      wrapper.get(selector).attributes('aria-label')

    expect(labelOf('[data-testid="choir-maker-play"]')).toBe('Play')
    expect(labelOf('[data-testid="track-0"] [data-testid="track-play"]')).toBe(
      'Track 1: play only this one',
    )
    expect(labelOf('[data-testid="track-1"] [data-testid="track-play"]')).toBe(
      'Track 2: pause',
    )
  })
})

describe('ChoirMakerDisplay - See my voice', () => {
  const PANEL = '[data-testid="choir-maker-preview-panel"]'
  const previewLevel = { rms: 0.05, peak: 0.2 }

  test('should show the voice only while it is on', async () => {
    const wrapper = mountDisplay({})
    await wrapper.setProps({ previewLevel })

    expect(wrapper.find(PANEL).exists()).toBe(false)

    await wrapper.get('[data-testid="choir-maker-preview"]').trigger('click')

    expect(wrapper.find(PANEL).exists()).toBe(true)
  })

  test('should still show the voice once there are tracks', async () => {
    useSettings().isPreviewEnabled.value = true
    const wrapper = mountDisplay({
      tracks: [createTrack(), ...noTracks.slice(1)],
    })
    await wrapper.setProps({ previewLevel })

    expect(wrapper.find(PANEL).exists()).toBe(true)
  })
})
