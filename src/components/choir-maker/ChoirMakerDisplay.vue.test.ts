// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import { DEFAULT_PREVIEW_ENABLED, useSettings } from '@/composables/useSettings'
import en from '@/locales/en.json'
import { ALLOWED_BPMS, NO_BEAT } from './beat'
import { DEFAULT_TRACK_SETTINGS, type Track, MAX_TRACKS } from './tracks'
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
): TracksPlayer => ({
  sounds: computed(() => noTracks),
  failedSlots: computed(() => noTracks.map(() => false)),
  isReading: computed(() => isReading),
  mixTracks: computed(() => noTracks),
  isPlaying: ref(soloSlot !== null),
  positionMs: ref(0),
  endMs: computed(() => 0),
  soloSlot: ref(soloSlot),
  play: () => {},
  playOnly: () => {},
  pause: () => {},
  seekTo: () => {},
})

function mountDisplay({
  tracks = noTracks as (Track | null)[],
  isReading = false,
  isRestoring = false,
  shouldHearTracks = true,
  bpm = NO_BEAT as number,
  shouldHearBeat = false,
  soloSlot = null as number | null,
}) {
  return mount(ChoirMakerDisplay, {
    props: {
      tracks,
      player: createPlayer(isReading, soloSlot),
      isRestoring,
      shouldHearTracks,
      bpm,
      shouldHearBeat,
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
      given: 'the track being read will not be heard anyway',
      state: { isReading: true, shouldHearTracks: false },
      isReady: true,
    },
  ])('should be $isReady when $given', ({ state, isReady }) => {
    const button = mountDisplay(state).get('[data-testid="track-record"]')

    expect(button.attributes('disabled') === undefined).toBe(isReady)
  })

  /* The saved tracks were recorded to a tempo that isn't known yet */
  test('should lock the tempo while saved tracks are coming in', () => {
    const isTempoLocked = (isRestoring: boolean) =>
      mountDisplay({ isRestoring })
        .get('[data-testid="choir-maker-tempo"]')
        .get('[role="combobox"]')
        .attributes('aria-disabled') === 'true'

    expect(isTempoLocked(true)).toBe(true)
    expect(isTempoLocked(false)).toBe(false)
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
  const [bpm] = ALLOWED_BPMS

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
