// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { frequencyToNote } from '@/utils/noteUtils'
import { NO_BEAT } from './beat'
import TrackRow, { type TrackRecordingState } from './TrackRow.vue'

const NOTE = '[data-testid="live-note-label"]'

function mountRow(recordingState: TrackRecordingState, showNotes = true) {
  return mount(TrackRow, {
    props: {
      slotIndex: 0,
      track: null,
      sound: null,
      failure: null,
      isChangingKey: false,
      copySlot: 0,
      canCopy: true,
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

describe('TrackRow - sung note', () => {
  /* In the count-in too, so the singer can find the note first */
  test.each(['countIn', 'recording'] as const)(
    'should show the note being sung into this track while %s',
    (recordingState) => {
      expect(mountRow(recordingState).get(NOTE).text()).toBe('A4')
    },
  )

  test.each([true, false])(
    'should show the count-in with notes switched on: %s',
    (showNotes) => {
      const row = mountRow('countIn', showNotes)

      expect(row.get('[data-testid="track-count-in"]').text()).toBe('2')
    },
  )

  /* 'idle' is every other track while one is recorded */
  test.each(['idle', 'opening'] as const)(
    'should show no note while %s',
    (recordingState) => {
      expect(mountRow(recordingState).find(NOTE).exists()).toBe(false)
    },
  )

  test('should show no note when the singer has notes switched off', () => {
    expect(mountRow('recording', false).find(NOTE).exists()).toBe(false)
  })
})
