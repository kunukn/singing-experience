<script setup lang="ts">
import PitchReadoutRow from '@/components/pitch-detector/PitchReadoutRow.vue'
import type {
  PitchLaneDetection,
  PitchLaneId,
} from '@/components/pitch-detector/pitchLanes'
import { refThrottled, useMediaQuery } from '@vueuse/core'
import { programControls } from '@/constants/programControls'

/*
 * What the Voice Tuner shows: the two toggles and the readouts. It never
 * touches a microphone, so the real page and the debug page can feed it from
 * different sources.
 */
type Props = {
  /* One 'low' lane alone, both lanes with two singers */
  laneDetections: PitchLaneDetection[]
  micPermission: PermissionState | null
}

const props = defineProps<Props>()

const isPreviewEnabled = defineModel<boolean>('isPreviewEnabled', {
  required: true,
})
const isDuetEnabled = defineModel<boolean>('isDuetEnabled', { required: true })

const { t } = useI18n()

/* Detection runs every animation frame (60–120×/s), too fast to read the Hz
 * and % digits. The reading is sampled at once, not field by field, so the
 * note, cents bar and Hz always come from the same frame (the % has its own
 * clock, below) — a note crossing F#→G can't show G beside F#'s Hz. 50 ms
 * is about 20 samples a second; the cents bar's duration-100 transition is
 * longer, so each sample retargets the bar mid-glide and it moves without
 * steps. Leading and trailing edges both on: onset shows at once, silence
 * never sticks. */
const READOUT_SAMPLE_MS = 50
const sampledLaneDetections = refThrottled(
  toRef(props, 'laneDetections'),
  READOUT_SAMPLE_MS,
)

/* Clarity is reported for every frame, silence included, so the % kept
 * flickering even with nobody singing. It is sampled on its own, slower,
 * clock: nothing else on screen is derived from it, so a % from a few frames
 * earlier can't contradict the note or Hz beside it. Keyed by lane, so
 * toggling duet can't hand one voice the other's number. */
const CLARITY_SAMPLE_MS = 100
const sampledClarityByLane = refThrottled(
  computed(
    () =>
      Object.fromEntries(
        props.laneDetections.map((lane) => [lane.laneId, lane.clarity]),
      ) as Partial<Record<PitchLaneId, number>>,
  ),
  CLARITY_SAMPLE_MS,
)

const displayedLaneDetections = computed(() =>
  sampledLaneDetections.value.map((lane) => ({
    ...lane,
    clarity: sampledClarityByLane.value[lane.laneId] ?? lane.clarity,
  })),
)

/* A short screen (a phone in landscape) can't fit the full-size readout under
 * the header: even one voice ran off the bottom in Safari on an iPhone. There
 * every readout is a step smaller, and the duet sits side by side, as on the
 * pitch detector. */
const isShortViewport = useMediaQuery('(max-height: 599px)')

const isMicDenied = computed(() => props.micPermission === 'denied')

const isReadoutVisible = computed(
  () => isPreviewEnabled.value && props.micPermission === 'granted',
)

/* A blocked mic disables both toggles, so the hint can't point at them then */
const hint = computed(() =>
  isMicDenied.value
    ? t('errors.microphoneDenied')
    : t('generic.turnOnPreview', {
        toggle: t(programControls.seeMyVoice.labelKey),
      }),
)
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center"
    :class="isShortViewport ? 'gap-2' : 'gap-8'"
    data-testid="voice-tuner"
  >
    <!-- Two equal columns, each button hugging the middle, so the gap sits on
         the screen's centre line and lines up with the duet readouts below -->
    <div
      class="grid grid-cols-[1fr_1fr] items-center gap-2 *:first:justify-self-end *:last:justify-self-start sm:gap-4"
    >
      <ToggleIconButton
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        :disabled="isMicDenied"
      />
      <ToggleIconButton
        v-model="isDuetEnabled"
        control="duet"
        :disabled="isMicDenied"
      />
    </div>

    <!-- The hint and the readouts share one cell, and the readouts hide with
         `invisible`, so turning "See my voice" on moves nothing -->
    <div
      class="grid w-full place-items-center"
      :class="isShortViewport ? 'max-w-2xl' : 'max-w-md'"
    >
      <PitchReadoutRow
        class="[grid-area:1/1]"
        :class="isReadoutVisible ? 'visible' : 'invisible'"
        :laneDetections="displayedLaneDetections"
        :isVisible="isReadoutVisible"
        :isStacked="!isShortViewport"
        isFramed
        :isCompact="isShortViewport"
      />
      <p
        v-if="!isReadoutVisible"
        class="text-center text-(--p-text-muted-color) [grid-area:1/1]"
        data-testid="voice-tuner-hint"
      >
        {{ hint }}
      </p>
    </div>
  </div>
</template>
