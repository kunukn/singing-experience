// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import { DEFAULT_PREVIEW_ENABLED, useSettings } from '@/composables/useSettings'
import en from '@/locales/en.json'
import { NO_BEAT } from './beat'
import { DEFAULT_LAYER_SETTINGS, type Layer, MAX_LAYERS } from './layers'
import type { LayersPlayer } from './useLayersPlayer'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'

const noLayers = Array.from({ length: MAX_LAYERS }, () => null)

const createLayer = (): Layer => ({
  ...DEFAULT_LAYER_SETTINGS,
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
): LayersPlayer => ({
  sounds: computed(() => noLayers),
  failedSlots: computed(() => noLayers.map(() => false)),
  isReading: computed(() => isReading),
  tracks: computed(() => noLayers),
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
  layers = noLayers as (Layer | null)[],
  isReading = false,
  isRestoring = false,
  shouldHearTracks = true,
  soloSlot = null as number | null,
}) {
  return mount(VoiceLayersDisplay, {
    props: {
      layers,
      player: createPlayer(isReading, soloSlot),
      isRestoring,
      shouldHearTracks,
      bpm: NO_BEAT,
      shouldHearBeat: false,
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

describe('VoiceLayersDisplay - when Record is ready', () => {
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
    const button = mountDisplay(state).get('[data-testid="layer-record"]')

    expect(button.attributes('disabled') === undefined).toBe(isReady)
  })

  /* The saved tracks were recorded to a tempo that isn't known yet */
  test('should lock the tempo while saved tracks are coming in', () => {
    const isTempoLocked = (isRestoring: boolean) =>
      mountDisplay({ isRestoring })
        .get('[data-testid="layers-tempo"]')
        .get('[role="combobox"]')
        .attributes('aria-disabled') === 'true'

    expect(isTempoLocked(true)).toBe(true)
    expect(isTempoLocked(false)).toBe(false)
  })
})

describe('VoiceLayersDisplay - which tracks are shown', () => {
  const recorded = (...numbers: number[]) =>
    noLayers.map((_, slot) =>
      numbers.includes(slot + 1) ? createLayer() : null,
    )
  const all = noLayers.map((_, slot) => slot + 1)

  test.each([
    { given: 'nothing is recorded', layers: recorded(), shown: [1] },
    { given: 'two are recorded', layers: recorded(1, 2), shown: [1, 2, 3] },
    {
      given: 'one in the middle was removed',
      layers: recorded(1, 3),
      shown: [1, 2, 3],
    },
    {
      given: 'only a later one is left',
      layers: recorded(3),
      shown: [1, 3],
    },
    { given: 'all are recorded', layers: recorded(...all), shown: all },
  ])('should be $shown when $given', ({ layers, shown }) => {
    const rows = mountDisplay({ layers }).findAll('[role="group"]')

    expect(rows.map((row) => row.attributes('aria-label'))).toEqual(
      shown.map((number) => `Track ${number}`),
    )
  })
})

describe('VoiceLayersDisplay - one track playing alone', () => {
  test('should offer Pause on that track and Play for all of them', () => {
    const wrapper = mountDisplay({
      layers: [createLayer(), createLayer(), ...noLayers.slice(2)],
      soloSlot: 1,
    })
    const labelOf = (selector: string) =>
      wrapper.get(selector).attributes('aria-label')

    expect(labelOf('[data-testid="layers-play"]')).toBe('Play')
    expect(labelOf('[data-testid="layer-0"] [data-testid="layer-play"]')).toBe(
      'Track 1: play only this one',
    )
    expect(labelOf('[data-testid="layer-1"] [data-testid="layer-play"]')).toBe(
      'Track 2: pause',
    )
  })
})

describe('VoiceLayersDisplay - See my voice', () => {
  const PANEL = '[data-testid="layers-preview-panel"]'
  const previewLevel = { rms: 0.05, peak: 0.2 }

  test('should show the voice only while it is on', async () => {
    const wrapper = mountDisplay({})
    await wrapper.setProps({ previewLevel })

    expect(wrapper.find(PANEL).exists()).toBe(false)

    await wrapper.get('[data-testid="layers-preview"]').trigger('click')

    expect(wrapper.find(PANEL).exists()).toBe(true)
  })

  test('should still show the voice once there are tracks', async () => {
    useSettings().isPreviewEnabled.value = true
    const wrapper = mountDisplay({
      layers: [createLayer(), ...noLayers.slice(1)],
    })
    await wrapper.setProps({ previewLevel })

    expect(wrapper.find(PANEL).exists()).toBe(true)
  })
})
