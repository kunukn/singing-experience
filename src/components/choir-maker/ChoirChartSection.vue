<script setup lang="ts">
import { centsLabel } from '@/components/song-analyser/melodyMapGeometry'
import { INTERVAL_KEYS } from '@/utils/intervals'
import { midiToNoteLabel } from '@/utils/noteUtils'

import ChoirChart from './ChoirChart.vue'
import ChoirChartLegend from './ChoirChartLegend.vue'
import {
  describeHarmony,
  findHarmonies,
  nameVoices,
  placeCurves,
  placeSung,
  transposeSinging,
  tuneSinging,
} from './choirHarmony'
import type { Track } from './tracks'
import { useChoirNotes } from './useChoirNotes'
import { useTrackColors } from './useTrackColors'
import type { TrackSound } from './useTrackSounds'

/*
 * What the tracks sing together: all their notes on one chart, and above it the
 * notes at the playhead with the interval or chord they make.
 */
type Props = {
  tracks: readonly (Track | null)[]
  sounds: readonly (TrackSound | null)[]
  /* Where the last sound ends */
  endMs: number
  playheadMs: number
  /* The track playing alone */
  soloSlot: number | null
  bpm: number
  /* All tracks are playing */
  isPlaying: boolean
  canPlay: boolean
  /* Something is being recorded */
  isLocked: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  seek: [ms: number]
  togglePlay: []
}>()

/* Closed until asked for: finding the notes takes a moment */
const isOpen = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const trackColors = useTrackColors()

/* Not during a take, which needs the processor to itself */
const { singing, isFinding, progress } = useChoirNotes(
  () => props.tracks.map((track) => track?.take.blob ?? null),
  () => isOpen.value && !props.isLocked,
)

/* What was found in every track, on the timeline */
const placed = computed(() =>
  props.tracks.flatMap((track, slot) => {
    const sung = singing.value[slot]
    const durationMs = props.sounds[slot]?.durationMs
    if (!track || !sung || durationMs === undefined) return []

    const found = transposeSinging(
      track.isAutotuneOn ? tuneSinging(sung) : sung,
      track.transpose,
    )

    return {
      notes: placeSung(slot, found.notes, track, durationMs),
      slides: placeSung(slot, found.slides, track, durationMs),
      unclear: placeSung(slot, found.unclear, track, durationMs),
      curves: placeCurves(slot, found.pitchLine, track, durationMs),
    }
  }),
)
const placedNotes = computed(() => placed.value.flatMap(({ notes }) => notes))
const slides = computed(() => placed.value.flatMap((one) => one.slides))
const unclear = computed(() => placed.value.flatMap((one) => one.unclear))
const curves = computed(() => placed.value.flatMap((one) => one.curves))

const heardSlots = computed(() =>
  props.tracks.map((track, slot) =>
    props.soloSlot === null ? (track?.isOn ?? false) : props.soloSlot === slot,
  ),
)
const harmonies = computed(() =>
  findHarmonies(placedNotes.value.filter(({ slot }) => heardSlots.value[slot])),
)
const soundingNotes = computed(
  () =>
    harmonies.value.find(
      ({ startMs, endMs }) =>
        props.playheadMs >= startMs && props.playheadMs < endMs,
    )?.notes ?? [],
)
const harmony = computed(() =>
  describeHarmony(soundingNotes.value.map(({ midi }) => midi)),
)
/* Lowest first, as on a keyboard */
const soundingLabels = computed(() =>
  nameVoices(soundingNotes.value).map(({ slot, noteMidi, cents }) => ({
    slot,
    name: midiToNoteLabel(noteMidi).label,
    cents: centsLabel(cents),
  })),
)

const harmonyLabel = computed(() => {
  const { name } = harmony.value
  if (name === null) return ''
  if (name.kind === 'sameNote') return t('choirMaker.chart.sameNote')
  if (name.kind === 'chord') {
    return t('toneDetector.chordName', { name: name.name })
  }

  return t(`voiceEffects.intervals.${INTERVAL_KEYS[name.semitones - 1]}`)
})
/* A voice with no one note to name: sliding, or not clear enough */
const isSoundingUnclear = computed(() =>
  [...slides.value, ...unclear.value].some(
    ({ slot, startMs, endMs }) =>
      heardSlots.value[slot] &&
      props.playheadMs >= startMs &&
      props.playheadMs < endMs,
  ),
)
const emptyLabel = computed(() => {
  if (isFinding.value) return t('voiceEffects.notesMap.tracking')

  if (placedNotes.value.length === 0) return t('choirMaker.chart.noNotes')

  return t(
    isSoundingUnclear.value
      ? 'choirMaker.chart.unclear'
      : 'choirMaker.chart.silent',
  )
})
</script>

<template>
  <CollapsibleSection
    v-model:open="isOpen"
    :title="t('graceKelly.tabs.harmonyChart')"
    toggleTestId="choir-chart-toggle"
    data-testid="choir-chart-section"
    :data-finding="isFinding"
  >
    <template v-if="isOpen" #summary>
      <ChoirChartLegend />
    </template>
    <div v-if="isOpen" class="flex flex-col gap-2">
      <div class="flex items-center gap-3">
        <!-- The big Play button is off screen here on a phone -->
        <PrimeButton
          :icon="isPlaying ? 'pi pi-pause' : 'pi pi-play'"
          :iconClass="isPlaying ? undefined : 'translate-x-px'"
          :aria-label="t(isPlaying ? 'generic.pause' : 'generic.play')"
          :disabled="!canPlay"
          size="small"
          severity="success"
          rounded
          data-testid="choir-chart-play"
          @click="emit('togglePlay')"
        />
        <!-- min-h-15 = the notes (6) with their cents (4) + the harmony line (5),
             so the chart stays put when the harmony comes and goes -->
        <div
          class="flex min-h-15 min-w-0 flex-col justify-center"
          data-testid="choir-chart-now"
        >
          <p class="flex min-h-6 items-center gap-2 font-semibold">
            <!-- The cents go below the name: beside it, six voices wouldn't fit
                 on a phone. min-w-8 = the widest cents, so nothing shifts. -->
            <span
              v-for="{ slot, name, cents } in soundingLabels"
              :key="slot"
              class="flex min-w-8 flex-col"
            >
              <span :style="{ color: trackColors[slot] }">{{ name }}</span>
              <span
                class="text-xs font-normal text-(--p-text-muted-color) tabular-nums"
                dir="ltr"
                >{{ cents }}</span
              >
            </span>
            <span
              v-if="soundingLabels.length === 0"
              class="text-sm font-normal text-(--p-text-muted-color)"
              >{{ emptyLabel }}</span
            >
          </p>
          <p
            v-if="harmonyLabel"
            class="text-sm"
            data-testid="choir-chart-harmony"
          >
            {{ harmonyLabel }}
          </p>
        </div>
      </div>
      <PrimeProgressBar
        :value="Math.round(progress * 100)"
        :showValue="false"
        class="h-1"
        :class="{ invisible: !isFinding }"
      />
      <ChoirChart
        v-if="endMs > 0"
        :notes="placedNotes"
        :slides="slides"
        :curves="curves"
        :unclear="unclear"
        :colors="trackColors"
        :heardSlots="heardSlots"
        :durationMs="endMs"
        :playheadMs="playheadMs"
        :bpm="bpm"
        :label="t('graceKelly.tabs.harmonyChart')"
        :isLocked="isLocked"
        @seek="emit('seek', $event)"
      />
      <p class="text-xs text-(--p-text-muted-color)">
        {{ t('choirMaker.chart.hint') }}
      </p>
    </div>
  </CollapsibleSection>
</template>
