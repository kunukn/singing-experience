// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { NO_BEAT } from './beat'
import { MAX_LAYERS } from './layers'
import type { LayersPlayer } from './useLayersPlayer'
import VoiceLayersDisplay from './VoiceLayersDisplay.vue'

const noLayers = Array.from({ length: MAX_LAYERS }, () => null)

const createPlayer = (isReading: boolean): LayersPlayer => ({
  sounds: computed(() => noLayers),
  failedSlots: computed(() => noLayers.map(() => false)),
  isReading: computed(() => isReading),
  tracks: computed(() => noLayers),
  isPlaying: ref(false),
  positionMs: ref(0),
  endMs: computed(() => 0),
  play: () => {},
  pause: () => {},
  seekTo: () => {},
})

function mountDisplay({
  isReading = false,
  isRestoring = false,
  shouldHearTracks = true,
}) {
  return mount(VoiceLayersDisplay, {
    props: {
      layers: noLayers,
      player: createPlayer(isReading),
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

beforeEach(() => localStorage.clear())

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
    const buttons = mountDisplay(state).findAll('[data-testid="layer-record"]')

    expect(buttons).toHaveLength(MAX_LAYERS)
    for (const button of buttons) {
      expect(button.attributes('disabled') === undefined).toBe(isReady)
    }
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
