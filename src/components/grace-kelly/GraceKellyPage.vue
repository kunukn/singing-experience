<script setup lang="ts">
import { G2_MIDI } from '@/utils/noteUtils'
import { isAllowedTempo } from '@/utils/tempo'
import { useLocalStorage } from '@vueuse/core'
import GraceKellyDisplay from './GraceKellyDisplay.vue'
import GraceKellyHarmonyDisplay from './GraceKellyHarmonyDisplay.vue'
import GraceKellySingDisplay from './GraceKellySingDisplay.vue'
import {
  DEFAULT_BPM,
  GRACE_KELLY_TEMPO,
  START_TONE_MIDI_MAX,
  START_TONE_MIDI_MIN,
} from './graceKellyConstants'
import { VOZ_MELODIES } from './graceKellyMelodies'
import { useGraceKelly } from './useGraceKelly'
import { useGraceKellyHarmony } from './useGraceKellyHarmony'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()

const TAB_VALUES = ['sing', 'harmony', 'harmony-chart', 'sing-live'] as const
type GraceKellyTab = (typeof TAB_VALUES)[number]
const DEFAULT_TAB: GraceKellyTab = 'sing'

const DEFAULT_VOZ_INDEX = VOZ_MELODIES.length - 1
const VOZ_COUNT = VOZ_MELODIES.length
const DEFAULT_START_TONE_MIDI = G2_MIDI // 43
/* All parts by VOZ_MELODIES index — the harmony tab starts with every voice on. */
const ALL_VOZ_INDICES = VOZ_MELODIES.map((_, index) => index)

const vozIndex = useLocalStorage('syng.graceKellyVozIndex', DEFAULT_VOZ_INDEX)
if (
  typeof vozIndex.value !== 'number' ||
  !Number.isInteger(vozIndex.value) ||
  vozIndex.value < 0 ||
  vozIndex.value >= VOZ_COUNT
) {
  vozIndex.value = DEFAULT_VOZ_INDEX
}

const startToneMidi = useLocalStorage(
  'syng.graceKellyStartToneMidi',
  DEFAULT_START_TONE_MIDI,
)
if (
  startToneMidi.value < START_TONE_MIDI_MIN ||
  startToneMidi.value > START_TONE_MIDI_MAX
) {
  startToneMidi.value = DEFAULT_START_TONE_MIDI
}

const bpm = useLocalStorage('syng.graceKellyBpm', DEFAULT_BPM)
if (!isAllowedTempo(bpm.value, GRACE_KELLY_TEMPO)) {
  bpm.value = DEFAULT_BPM
}

/* Which voices the harmony tab plays/shows. Reset to all six if persisted data
 * is malformed (not an array of unique in-range integers). */
const selectedVozIndices = useLocalStorage<number[]>(
  'syng.graceKellyHarmonyVoices',
  ALL_VOZ_INDICES,
)
const isValidVozSelection =
  Array.isArray(selectedVozIndices.value) &&
  selectedVozIndices.value.every(
    (value) => Number.isInteger(value) && value >= 0 && value < VOZ_COUNT,
  ) &&
  new Set(selectedVozIndices.value).size === selectedVozIndices.value.length
if (!isValidVozSelection) {
  selectedVozIndices.value = [...ALL_VOZ_INDICES]
}

/* Active tab lives only in the URL (?tab=sing|harmony|harmony-chart|sing-live) — the single
 * source of truth. Unknown/missing values fall back to the default so a panel
 * always shows. replace() keeps tab switches out of the browser history. */
const activeTab = computed<GraceKellyTab>({
  get() {
    const tab = route.query.tab
    return TAB_VALUES.includes(tab as GraceKellyTab)
      ? (tab as GraceKellyTab)
      : DEFAULT_TAB
  },
  set(tab) {
    router.replace({ query: { ...route.query, tab } })
  },
})

/* "Sing live" metronome — a click track + count-in to guide the beat. Default
 * on since it's a singing aid; toggled from the Sing live controls. */
const isMetronomeEnabled = useLocalStorage('syng.graceKellyMetronome', true)

/* Active-bar highlight — the green box over the current measure. Shared by the
 * "Sing along" and "Sing live" tabs (one toggle, one setting). Default on; purely
 * visual, so (unlike the metronome) it is not handed to the game composables. */
const isBarHighlightEnabled = useLocalStorage(
  'syng.graceKellyBarHighlight',
  true,
)

/* Note-name labels above every note on the sheet. Shared by all three tabs — the
 * "Sing along" and "Sing live" tabs (GraceKellySingSheet) and the "Harmony" tab
 * (GraceKellyAllSheets). Default off; purely visual. */
const areToneLabelsShown = useLocalStorage('syng.graceKellyToneLabels', false)

/* Melody "Guide" — plays the tune aloud during Sing-live as a singing aid.
 * Default off; leaks into the mic and skews scoring, which is acceptable. */
const isMelodyGuideEnabled = useLocalStorage(
  'syng.graceKellyMelodyGuide',
  false,
)

const game = useGraceKelly()
const harmonyGame = useGraceKellyHarmony()
/* Silent timeline for the "Sing live" tab — advances the sheet on the BPM clock
 * with no playback; the singer's mic supplies the sound (plus the metronome). */
const singGame = useGraceKelly({
  silent: () => !isMelodyGuideEnabled.value,
  metronomeEnabled: isMetronomeEnabled,
})
/* Audible instance for the "Sing live" tab's ♪/Mute preview — plays the melody
 * out loud so the singer can hear it before singing. Shares the metronome ref so
 * the click track + count-in play under the preview too when the Beat toggle is on. */
const singPreviewGame = useGraceKelly({
  metronomeEnabled: isMetronomeEnabled,
})

/* One shared audio engine drives every tab — stop any in-flight playback when
 * switching so the inactive tab can't keep scheduling notes underneath. */
watch(activeTab, () => {
  game.stop()
  harmonyGame.stop()
  singGame.stop()
  singPreviewGame.stop()
})
</script>

<template>
  <div class="mx-auto w-full max-w-400">
    <ProgramHeader programKey="graceKelly" class="mb-2" />
    <PrimeTabs v-model:value="activeTab">
      <PrimeTabList>
        <PrimeTab value="sing">{{ t('graceKelly.tabs.singAlong') }}</PrimeTab>
        <PrimeTab value="harmony">{{ t('graceKelly.tabs.harmony') }}</PrimeTab>
        <PrimeTab value="harmony-chart">
          {{ t('graceKelly.tabs.harmonyChart') }}
        </PrimeTab>
        <PrimeTab value="sing-live">{{ t('graceKelly.tabs.sing') }}</PrimeTab>
      </PrimeTabList>
      <PrimeTabPanels class="px-0">
        <PrimeTabPanel value="sing">
          <GraceKellyDisplay
            :game="game"
            :isActive="activeTab === 'sing'"
            v-model:vozIndex="vozIndex"
            v-model:startToneMidi="startToneMidi"
            v-model:bpm="bpm"
            v-model:isBarHighlightEnabled="isBarHighlightEnabled"
            v-model:areToneLabelsShown="areToneLabelsShown"
          />
        </PrimeTabPanel>
        <PrimeTabPanel value="harmony">
          <GraceKellyHarmonyDisplay
            :game="harmonyGame"
            :isActive="activeTab === 'harmony'"
            v-model:startToneMidi="startToneMidi"
            v-model:bpm="bpm"
            v-model:selectedVozIndices="selectedVozIndices"
            v-model:areToneLabelsShown="areToneLabelsShown"
          />
        </PrimeTabPanel>
        <PrimeTabPanel value="harmony-chart">
          <GraceKellyHarmonyDisplay
            :game="harmonyGame"
            :isActive="activeTab === 'harmony-chart'"
            view="chart"
            v-model:startToneMidi="startToneMidi"
            v-model:bpm="bpm"
            v-model:selectedVozIndices="selectedVozIndices"
            v-model:areToneLabelsShown="areToneLabelsShown"
          />
        </PrimeTabPanel>
        <PrimeTabPanel value="sing-live">
          <GraceKellySingDisplay
            :game="singGame"
            :previewGame="singPreviewGame"
            :isActive="activeTab === 'sing-live'"
            v-model:vozIndex="vozIndex"
            v-model:startToneMidi="startToneMidi"
            v-model:bpm="bpm"
            v-model:isMetronomeEnabled="isMetronomeEnabled"
            v-model:isMelodyGuideEnabled="isMelodyGuideEnabled"
            v-model:isBarHighlightEnabled="isBarHighlightEnabled"
            v-model:areToneLabelsShown="areToneLabelsShown"
          />
        </PrimeTabPanel>
      </PrimeTabPanels>
    </PrimeTabs>
  </div>
</template>
