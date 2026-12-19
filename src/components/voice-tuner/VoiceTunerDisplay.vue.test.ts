// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'
import type { PitchLaneDetection } from '@/components/pitch-detector/pitchLanes'
import en from '@/locales/en.json'
import { frequencyToNote } from '@/utils/noteUtils'
import VoiceTunerDisplay from './VoiceTunerDisplay.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const QUIET = { rms: 0.003, peak: 0.01 }

function silentLane(laneId: 'low' | 'high'): PitchLaneDetection {
  return { laneId, noteInfo: null, frequency: null, clarity: 0, isClean: false }
}

function singingLane(
  laneId: 'low' | 'high',
  frequency: number,
): PitchLaneDetection {
  return {
    laneId,
    noteInfo: frequencyToNote(frequency),
    frequency,
    clarity: 0.95,
    isClean: true,
  }
}

async function mountDuet(laneDetections: PitchLaneDetection[]) {
  const wrapper = mount(VoiceTunerDisplay, {
    props: {
      isPreviewEnabled: true,
      isDuetEnabled: true,
      laneDetections,
      soundLevel: QUIET,
      micPermission: 'granted',
    },
    global: {
      plugins: [i18n],
      stubs: { ToggleIconButton: true, PitchReadoutRow: true },
    },
  })
  /* Longer than the quiet singing the hint waits for */
  vi.advanceTimersByTime(1500)
  await nextTick()

  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('VoiceTunerDisplay - volume', () => {
  test.each([
    { singer: 'low', lanes: [singingLane('low', 196), silentLane('high')] },
    { singer: 'high', lanes: [silentLane('low'), singingLane('high', 440)] },
  ])(
    'should ask for more when only the $singer voice sings quietly',
    async ({ lanes }) => {
      const wrapper = await mountDuet(lanes)

      expect(wrapper.findAll('[data-testid="volume-bar"]')).toHaveLength(1)
      expect(wrapper.get('[data-testid="volume-bar-hint"]').text()).toBe(
        en.songAnalyser.volume.tooQuiet,
      )
      wrapper.unmount()
    },
  )

  test('should not ask for more in silence', async () => {
    const wrapper = await mountDuet([silentLane('low'), silentLane('high')])

    expect(wrapper.get('[data-testid="volume-bar-hint"]').text()).toBe('')
    wrapper.unmount()
  })
})
