<script setup lang="ts">
import { useLocalStorage } from '@vueuse/core'
import SettingsSlider from './SettingsSlider.vue'
import ToneDetectorDisplay from './ToneDetectorDisplay.vue'
import {
  DEFAULT_TONE_DETECTOR_TAB,
  TONE_DETECTOR_PROFILES,
  TONE_DETECTOR_TABS,
  type ToneDetectorTab,
} from './toneDetectorProfiles'
import { useMultiToneDetection } from './useMultiToneDetection'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()

/* Active tab lives only in the URL (?tab=voices|instruments), as on
 * /pitch-detector. replace() keeps tab switches out of the browser history. */
const activeTab = computed<ToneDetectorTab>({
  get() {
    const tab = route.query.tab

    return TONE_DETECTOR_TABS.includes(tab as ToneDetectorTab)
      ? (tab as ToneDetectorTab)
      : DEFAULT_TONE_DETECTOR_TAB
  },
  set(tab) {
    router.replace({ query: { ...route.query, tab } })
  },
})
const isInstrumentsTab = computed(() => activeTab.value === 'instruments')
const profile = computed(() => TONE_DETECTOR_PROFILES[activeTab.value])

const DEFAULT_VALUE = 5

function isValidSetting(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 10
  )
}

const sensitivity = useLocalStorage('syng.sensitivity', DEFAULT_VALUE)
const noiseGate = useLocalStorage('syng.noiseGate', DEFAULT_VALUE)

if (!isValidSetting(sensitivity.value)) sensitivity.value = DEFAULT_VALUE
if (!isValidSetting(noiseGate.value)) noiseGate.value = DEFAULT_VALUE

const detection = useMultiToneDetection({ sensitivity, noiseGate, profile })
</script>

<template>
  <PrimeTabs
    v-model:value="activeTab"
    class="flex flex-1 flex-col items-center gap-4"
  >
    <PrimeTabList class="w-full">
      <PrimeTab
        v-for="tab in TONE_DETECTOR_TABS"
        :key="tab"
        :value="tab"
        :data-testid="`tone-detector-tab-${tab}`"
      >
        {{ t(`toneDetector.tabs.${tab}`) }}
      </PrimeTab>
    </PrimeTabList>

    <ToneDetectorDisplay
      :detection="detection"
      :description="
        isInstrumentsTab
          ? t('toneDetector.instrumentsDescription')
          : t('toneDetector.voicesDescription')
      "
      :showChord="isInstrumentsTab"
    >
      <div
        class="flex w-full flex-col gap-8 rounded-lg bg-(--p-content-background) p-4"
      >
        <SettingsSlider
          v-model="sensitivity"
          :description="t('toneDetector.sensitivityDescription')"
          :label="t('toneDetector.sensitivity')"
          :minLabel="t('toneDetector.strict')"
          :maxLabel="t('toneDetector.loose')"
        />

        <SettingsSlider
          v-model="noiseGate"
          :description="t('toneDetector.noiseGateDescription')"
          :label="t('toneDetector.noiseGate')"
          :minLabel="t('toneDetector.quiet')"
          :maxLabel="t('toneDetector.loud')"
        />
      </div>
    </ToneDetectorDisplay>
  </PrimeTabs>
</template>
