<script setup lang="ts">
import { useTimeoutFn } from '@vueuse/core'
import { MY_RANGE_INDEX } from '@/constants/voiceRanges'
import {
  type MidiRange,
  normalizeVoiceRange,
} from '@/utils/normalizeVoiceRange'
import { frequencyToMidi } from '@/utils/noteUtils'
import { SAVED_FLASH_MS, useRangeFinder } from './useRangeFinder'
import VoiceRangeEndPicker from './VoiceRangeEndPicker.vue'
import VoiceRangeExplorePanel from './VoiceRangeExplorePanel.vue'
import VoiceRangeResult from './VoiceRangeResult.vue'
import VoiceRangeSearchStep from './VoiceRangeSearchStep.vue'
import VoiceRangeSlots from './VoiceRangeSlots.vue'
import VoiceRangeWidth from './VoiceRangeWidth.vue'
import VoiceTypeComparison from './VoiceTypeComparison.vue'
import { formatRange, withHighest, withLowest } from './voiceRangeNotes'

type Props = {
  /* The real mic on the page, simulated input on the test page */
  detection: {
    frequency: Readonly<Ref<number | null>>
    isClean: Readonly<Ref<boolean>>
    /* Mic level (RMS, 0–1), also while no clean pitch is heard */
    level: Readonly<Ref<number>>
    isListening: Readonly<Ref<boolean>>
    error: Readonly<Ref<string | null>>
    start: () => void | Promise<void>
    stop: () => void
  }
  /* Test page: "See your voice" drives `detection` instead of opening the mic */
  simulateIdlePreview?: boolean
}

const props = defineProps<Props>()

const { t } = useI18n()

const route = useRoute()
const router = useRouter()

const TAB_VALUES = ['range', 'explore'] as const
type FinderTab = (typeof TAB_VALUES)[number]
const DEFAULT_TAB: FinderTab = 'range'

/* Active tab lives only in the URL (?tab=range|explore), as on /pitch-detector.
 * replace() keeps tab switches out of the browser history. */
const activeTab = computed<FinderTab>({
  get() {
    const tab = route.query.tab

    return TAB_VALUES.includes(tab as FinderTab)
      ? (tab as FinderTab)
      : DEFAULT_TAB
  },
  set(tab) {
    router.replace({ query: { ...route.query, tab } })
  },
})

const { myVoiceRange, setMyVoiceRange } = useMyVoiceRange()

/* The app-wide range selection every program shares, so a saved range is
 * already picked the next time the singer opens a game. */
const sharedRangeIndex = useVoiceRangeIndex('syng.rangeIndex')

const sungMidi = computed(() => {
  const { frequency, isClean, isListening } = props.detection

  return isListening.value && isClean.value && frequency.value
    ? frequencyToMidi(frequency.value)
    : null
})

const finder = useRangeFinder({
  sungMidi,
  soundLevel: () =>
    props.detection.isListening.value ? props.detection.level.value : 0,
})
const {
  step,
  mode,
  lowestMidi,
  highestMidi,
  candidateMidi,
  progress,
  isFilling,
  pauseReason,
} = finder

const isSearching = computed(
  () => step.value === 'low' || step.value === 'high',
)

/* "See your voice" — the live pitch on the chart between searches, so the
 * singer sees where their voice sits before pressing Find. During a search the
 * search's own detector draws the line. The setter keeps the shared setting
 * writable, so useIdlePreview can flip it off when permission is denied; the
 * getter is always false on a simulated page, so the real mic never opens. */
const { isPreviewEnabled } = useSettings()

const isRealIdlePreviewEnabled = computed({
  get: () => isPreviewEnabled.value && !props.simulateIdlePreview,
  set: (enabled: boolean) => {
    isPreviewEnabled.value = enabled
  },
})

const { previewFrequency, micPermission } = useIdlePreview({
  isGameActive: isSearching,
  isEnabled: isRealIdlePreviewEnabled,
})

/* Simulated idle preview: the one detector runs between searches while the
 * toggle is on. A search starting keeps the detector startSearch just started,
 * since this watcher flushes after it. */
const isSimulatedIdlePreviewOn = computed(
  () =>
    !!props.simulateIdlePreview && isPreviewEnabled.value && !isSearching.value,
)
watch(
  isSimulatedIdlePreviewOn,
  (isOn) => {
    if (isOn) void props.detection.start()
    else if (!isSearching.value) props.detection.stop()
  },
  { immediate: true },
)

const chartLiveMidi = computed(() => {
  if (isSearching.value || props.simulateIdlePreview) return sungMidi.value

  return previewFrequency.value === null
    ? null
    : frequencyToMidi(previewFrequency.value)
})

const {
  isPending: isJustSaved,
  start: startSavedFlash,
  stop: stopSavedFlash,
} = useTimeoutFn(() => {}, SAVED_FLASH_MS, { immediate: false })

const sungRange = computed(() =>
  lowestMidi.value === null || highestMidi.value === null
    ? null
    : {
        midiMin: Math.min(lowestMidi.value, highestMidi.value),
        midiMax: Math.max(lowestMidi.value, highestMidi.value),
      },
)

/* What "Use this" will save — the sung range, stretched to an octave if needed */
const foundRange = computed(() =>
  sungRange.value
    ? normalizeVoiceRange(sungRange.value.midiMin, sungRange.value.midiMax)
    : null,
)

/* A sung result waiting for "Use this" previews in the My range card, so the
 * headline and chart answer the question being decided rather than the range
 * it would replace. Try again or a hand pick drops it again. */
const pendingRange = computed(() =>
  step.value === 'result' ? foundRange.value : null,
)
const shownRange = computed(() => pendingRange.value ?? myVoiceRange.value)

/* A hand pick or slot overrides a pending sung result, which would otherwise
 * keep covering the range just picked */
function dismissResult() {
  if (step.value === 'result') finder.cancel()
}

/* Each picker pushes the other end away rather than refusing the pick (see
 * withLowest). They follow the shown range, so a pick while a sung result is
 * pending adjusts that result by hand and saves it, as any pick does. */
const lowestNote = computed({
  get: () => shownRange.value.midiMin,
  set: (midi: number) => {
    const { midiMin, midiMax } = withLowest(shownRange.value, midi)
    setMyVoiceRange(midiMin, midiMax)
    dismissResult()
  },
})

const highestNote = computed({
  get: () => shownRange.value.midiMax,
  set: (midi: number) => {
    const { midiMin, midiMax } = withHighest(shownRange.value, midi)
    setMyVoiceRange(midiMin, midiMax)
    dismissResult()
  },
})

async function startSearch(only?: 'low' | 'high') {
  stopSavedFlash()
  finder.start(only)
  await props.detection.start()
}

/* One end found — a one-end search, or a full search with an end skipped —
 * saves straight away: there is no sung range to review, and the result
 * screen would credit the singer with the end they didn't sing. The picker
 * setters keep the octave span, as a hand pick would. */
function saveSingleEnd() {
  /* Read both ends first: the picker setters dismiss the result, which clears them */
  const highest = highestMidi.value
  const lowest = lowestMidi.value
  if (highest !== null) highestNote.value = highest
  if (lowest !== null) lowestNote.value = lowest
  markSaved()
}

function finishStep() {
  finder.next()
  if (step.value !== 'result') return

  props.detection.stop()
  if (!sungRange.value) saveSingleEnd()
}

function cancelSearch() {
  finder.cancel()
  props.detection.stop()
}

function saveFoundRange() {
  if (!foundRange.value) return

  setMyVoiceRange(foundRange.value.midiMin, foundRange.value.midiMax)
  markSaved()
}

/* A saved slot is a quick hand pick: confirm it like a save, but leave any
 * running search alone — markSaved would cancel it. */
function applySlot(range: MidiRange) {
  setMyVoiceRange(range.midiMin, range.midiMax)
  sharedRangeIndex.value = MY_RANGE_INDEX
  startSavedFlash()
  dismissResult()
}

function markSaved() {
  sharedRangeIndex.value = MY_RANGE_INDEX
  startSavedFlash()
  finder.cancel()
}

/* Both panels stay mounted, so a result waiting for "Use this" survives a
 * switch — but a running search would keep listening behind a hidden tab. */
watch(activeTab, () => {
  if (isSearching.value) cancelSearch()
})

/* A refused mic prompt ends the search instead of leaving it listening to nothing */
watch(
  () => props.detection.error.value,
  (error) => {
    if (error && isSearching.value) finder.cancel()
  },
)

onUnmounted(() => {
  props.detection.stop()
})
</script>

<template>
  <div class="flex w-full grow flex-col items-center gap-4">
    <PrimeTabs
      v-model:value="activeTab"
      class="flex w-full flex-col gap-4"
      data-testid="voice-range-finder-tabs"
    >
      <PrimeTabList class="w-full">
        <PrimeTab value="range" data-testid="voice-range-finder-tab-range">
          {{ t('voiceRanges.myRange') }}
        </PrimeTab>
        <PrimeTab value="explore" data-testid="voice-range-finder-tab-explore">
          {{ t('voiceRangeFinder.tabs.explore') }}
        </PrimeTab>
      </PrimeTabList>

      <!-- p-0! beats PrimeVue's padding, which would widen the gap to the action bar below -->
      <PrimeTabPanels class="w-full p-0!">
        <PrimeTabPanel value="range" class="flex flex-col items-center gap-4">
          <section
            class="flex w-full flex-col gap-3 rounded-lg border border-(--p-content-border-color) bg-(--p-content-background) p-4"
            data-testid="my-range-card"
          >
            <!-- Stat-tile header: small label over the range -->
            <div class="flex flex-col items-start">
              <h2 class="text-sm font-medium text-(--p-text-muted-color)">
                {{ t('voiceRanges.myRange') }}
              </h2>
              <!--
                aria-live reads a new range aloud, standing in for the ✓ a
                screen reader can't see. A pending result is outlined dashed,
                so a preview never passes for a save.
              -->
              <p
                class="relative rounded-md text-3xl font-semibold tabular-nums"
                :class="
                  pendingRange
                    ? '-mx-2 px-2 outline-2 -outline-offset-2 outline-(--p-text-muted-color) outline-dashed'
                    : ''
                "
                dir="ltr"
                aria-live="polite"
                data-testid="my-range-notes"
                :data-pending="pendingRange ? 'true' : 'false'"
              >
                {{ formatRange(shownRange.midiMin, shownRange.midiMax) }}
                <!-- Absolutely placed so the range stays put while the ✓ comes and goes -->
                <Transition
                  leaveActiveClass="transition-opacity duration-500"
                  leaveToClass="opacity-0"
                >
                  <span
                    v-if="isJustSaved"
                    aria-hidden="true"
                    data-testid="my-range-saved"
                    class="absolute start-full top-1/2 ms-2 -translate-y-1/2 text-xl text-(--p-green-500)"
                  >
                    ✓
                  </span>
                </Transition>
              </p>
              <VoiceRangeWidth
                :midiMin="shownRange.midiMin"
                :midiMax="shownRange.midiMax"
              />
              <p
                v-if="pendingRange"
                class="text-sm text-(--p-text-muted-color)"
                data-testid="my-range-previous"
              >
                {{
                  t('voiceRangeFinder.previousRange', {
                    range: formatRange(
                      myVoiceRange.midiMin,
                      myVoiceRange.midiMax,
                    ),
                  })
                }}
              </p>
            </div>

            <!--
              Label | select | Sing columns are shared by both rows through
              subgrid, so both selects line up after the longest label in any
              language. gap-x-1 keeps each Sing pill tight to its select.
            -->
            <div
              class="grid grid-cols-[auto_auto_auto] items-center gap-x-1 gap-y-2 self-start"
            >
              <VoiceRangeEndPicker
                v-model="highestNote"
                end="high"
                :disabled="isSearching"
                @sing="startSearch('high')"
              />
              <VoiceRangeEndPicker
                v-model="lowestNote"
                end="low"
                :disabled="isSearching"
                @sing="startSearch('low')"
              />
            </div>

            <VoiceRangeSlots
              :midiMin="myVoiceRange.midiMin"
              :midiMax="myVoiceRange.midiMax"
              @applyRange="applySlot"
            />

            <!--
              Extra room above, so the slots don't read as part of the chart.
              Dimmed while See my voice is off, like Explore; a search always
              listens, so the chart stays lit while the singer sings.
            -->
            <VoiceTypeComparison
              :midiMin="shownRange.midiMin"
              :midiMax="shownRange.midiMax"
              :liveMidi="chartLiveMidi"
              :isListening="isPreviewEnabled || isSearching"
              class="mt-2"
            />
          </section>
        </PrimeTabPanel>

        <PrimeTabPanel value="explore" class="flex flex-col items-center gap-4">
          <VoiceRangeExplorePanel
            :liveMidi="chartLiveMidi"
            :isListening="isPreviewEnabled"
          />
        </PrimeTabPanel>
      </PrimeTabPanels>
    </PrimeTabs>

    <p v-if="detection.error.value" class="text-sm text-(--p-red-400)">
      {{ detection.error.value }}
    </p>

    <!--
      One action bar shared by both tabs, so the toggle stays put on a tab
      switch. Phones pin it to the bottom of the viewport: mt-auto pushes it
      down when the panel is short (Explore), and sticky holds it there while
      a tall panel (My range) scrolls under it, until it settles under the
      card. Native sticky over the document scroller, not an inner scroller,
      so iOS momentum and the URL-bar collapse keep working. The fade fills
      the gap-4 above, so the chart dissolves behind the bar instead of
      cutting off. pb-4 applies at every size, so the buttons never touch the
      bottom edge (e.g. phone landscape, which is past xs and not sticky).
      xs, not sm: sm would also pin the bar on small tablets (see style.css).
    -->
    <div
      class="flex w-full justify-center pb-4 max-xs:sticky max-xs:bottom-0 max-xs:z-10 max-xs:mt-auto max-xs:bg-(--p-content-background) max-xs:before:pointer-events-none max-xs:before:absolute max-xs:before:inset-x-0 max-xs:before:bottom-full max-xs:before:h-4 max-xs:before:bg-linear-to-t max-xs:before:from-(--p-content-background) max-xs:before:to-transparent"
      data-testid="voice-range-finder-actions"
    >
      <!-- Explore has no search, so it always shows the toggle; a pending
           result waits on My range (the tab switch already cancels a search) -->
      <div
        v-if="activeTab === 'explore' || step === 'idle'"
        class="flex items-center gap-2"
      >
        <PrimeButton
          v-if="activeTab === 'range'"
          severity="success"
          size="small"
          rounded
          data-testid="voice-range-finder-start"
          @click="startSearch()"
        >
          {{ t('voiceRangeFinder.findBySinging') }}
        </PrimeButton>
        <!-- Beside Find the text fits from xs up; alone on Explore it always fits -->
        <ToggleIconButton
          v-model="isPreviewEnabled"
          control="seeMyVoice"
          :disabled="!simulateIdlePreview && micPermission === 'denied'"
          :labelFrom="activeTab === 'range' ? 'xs' : 'always'"
        />
      </div>

      <VoiceRangeSearchStep
        v-else-if="isSearching"
        :step="step"
        :mode="mode"
        :sungMidi="sungMidi"
        :candidateMidi="candidateMidi"
        :progress="progress"
        :isFilling="isFilling"
        :pauseReason="pauseReason"
        :lowestMidi="lowestMidi"
        :highestMidi="highestMidi"
        @cancel="cancelSearch"
        @done="finishStep"
      />

      <VoiceRangeResult
        v-else-if="step === 'result' && sungRange && foundRange"
        :sungRange="sungRange"
        :foundRange="foundRange"
        @tryAgain="startSearch()"
        @use="saveFoundRange"
      />
    </div>
  </div>
</template>
