// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { frequencyToNote } from '@/utils/noteUtils'
import { NO_BEAT } from './beat'
import LayerRow, { type LayerRecordingState } from './LayerRow.vue'

const NOTE = '[data-testid="live-note-label"]'

function mountRow(recordingState: LayerRecordingState, showNotes = true) {
  return mount(LayerRow, {
    props: {
      slotIndex: 0,
      layer: null,
      sound: null,
      hasFailed: false,
      timelineMs: 10_000,
      playheadMs: 0,
      color: 'red',
      isPlayingAlone: false,
      isHeard: true,
      recordingState,
      canRecord: true,
      countIn: recordingState === 'countIn' ? 2 : null,
      bpm: NO_BEAT,
      beat: null,
      showNotes,
      /* A4 */
      sungNote: frequencyToNote(440),
      elapsedMs: 0,
      isLocked: recordingState !== 'idle',
    },
    global: {
      plugins: [
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
        PrimeVue,
      ],
    },
  })
}

describe('LayerRow - sung note', () => {
  test('should show the note being sung into this track', () => {
    expect(mountRow('recording').get(NOTE).text()).toBe('A4')
  })

  /* 'idle' is every other track while one is recorded */
  test.each(['idle', 'opening', 'countIn'] as const)(
    'should show no note while %s',
    (recordingState) => {
      expect(mountRow(recordingState).find(NOTE).exists()).toBe(false)
    },
  )

  test('should show no note when the singer has notes switched off', () => {
    expect(mountRow('recording', false).find(NOTE).exists()).toBe(false)
  })
})
