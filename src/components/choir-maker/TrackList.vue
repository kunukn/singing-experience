<script setup lang="ts">
import type { CopySource } from '@/components/copy-from/useCopyFrom'
import { formatClock } from '@/components/song-analyser/recorderFormat'
import type { NoteInfo } from '@/utils/noteUtils'

import TrackRow, { type TrackRecordingState } from './TrackRow.vue'
import { TIMELINE_PARTS, timelineLengthMs } from './trackTiming'
import type { Track, TrackSettings } from './tracks'
import { useTrackColors } from './useTrackColors'
import type { TrackFailure, TrackSound } from './useTrackSounds'

/*
 * The tracks under one ruler. They share a time scale, so sounds that line up
 * on screen are heard together, and one playhead runs through all of them.
 */
type Props = {
  tracks: readonly (Track | null)[]
  sounds: readonly (TrackSound | null)[]
  failures: readonly (TrackFailure | null)[]
  /* Those still sounding in the key before */
  changingSlots: readonly boolean[]
  /* Where the last sound ends */
  endMs: number
  playheadMs: number
  /* The track playing alone */
  soloSlot: number | null
  recordingSlot: number | null
  recordingState: TrackRecordingState
  canRecord: boolean
  /* Saved tracks are in, so an empty slot is really empty */
  canCopy: boolean
  /* Recordings in other programs, to copy into an empty slot */
  copySources?: readonly CopySource[]
  isCopying?: boolean
  countIn: number | null
  bpm: number
  /* 1–4 while recording to a beat */
  beat: number | null
  showNotes: boolean
  /* What the mic hears while recording */
  sungNote: NoteInfo | null
  elapsedMs: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  record: [slotIndex: number]
  stop: []
  update: [slotIndex: number, changes: Partial<TrackSettings>]
  copy: [from: number, to: number]
  copyFrom: [source: CopySource, slotIndex: number]
  remove: [slotIndex: number]
  seek: [ms: number]
  togglePlay: [slotIndex: number]
}>()

const SEEK_STEP_MS = 100

const { t } = useI18n()
const trackColors = useTrackColors()

const isLocked = computed(() => props.recordingState !== 'idle')
const timelineMs = computed(() =>
  timelineLengthMs(
    Math.max(props.endMs, isLocked.value ? props.playheadMs : 0),
  ),
)
const ticks = computed(() =>
  Array.from({ length: TIMELINE_PARTS + 1 }, (_, index) => ({
    percent: (index / TIMELINE_PARTS) * 100,
    label: formatClock((index / TIMELINE_PARTS) * timelineMs.value),
  })),
)

/* The recorded tracks and one empty one to record next, so a singer who wants
 * two tracks isn't handed six. Slots keep their number, colour and saved take:
 * a gap left by a removed track is the one to fill next. */
const nextSlot = computed(() => {
  const slot = props.tracks.indexOf(null)

  return slot === -1 ? null : slot
})
const shownSlots = computed(() =>
  [...props.tracks.keys()].filter(
    (slot) => props.tracks[slot] !== null || slot === nextSlot.value,
  ),
)

/* Where the singer would record next */
function handleCopy(slotIndex: number) {
  if (nextSlot.value !== null) emit('copy', slotIndex, nextSlot.value)
}

/* A removed track's row goes when an earlier one is already empty, and takes
 * the focus with it. A row that stays moves the focus itself. */
const list = useTemplateRef<HTMLElement>('list')
async function handleRemove(slotIndex: number) {
  const hadFocus = list.value?.contains(document.activeElement)
  emit('remove', slotIndex)
  await nextTick()
  if (!hadFocus || shownSlots.value.includes(slotIndex)) return

  list.value?.querySelector<HTMLElement>('[data-track-record]')?.focus()
}

/* As in TakePlayer: the sound jumps once, when the handle is let go */
const heldMs = ref<number | null>(null)
let isHoldingSlider = false
const shownMs = computed(() => heldMs.value ?? props.playheadMs)
const seekSliderPt = computed(() => ({
  handle: { 'aria-valuetext': formatClock(shownMs.value) },
}))

function handleSlide(ms: number) {
  const target = Math.min(ms, props.endMs)
  if (isHoldingSlider) heldMs.value = target
  else emit('seek', target)
}

function holdSlider() {
  isHoldingSlider = true
}

function releaseSlider() {
  isHoldingSlider = false
  if (heldMs.value === null) return

  emit('seek', heldMs.value)
  heldMs.value = null
}
</script>

<template>
  <!-- Rows are subgrids, so every lane starts and ends under the ruler. Below
       md the controls go above their lane, which gets the full width. -->
  <div
    ref="list"
    class="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-[auto_minmax(0,1fr)] md:gap-y-2"
    data-testid="track-list"
    :data-timeline-ms="timelineMs"
  >
    <div class="px-3 pb-1 md:col-start-2">
      <div
        class="relative mb-2 h-4 text-xs text-(--p-text-muted-color) tabular-nums"
        aria-hidden="true"
      >
        <span
          v-for="tick in ticks"
          :key="tick.percent"
          class="absolute -translate-x-1/2 rtl:translate-x-1/2"
          :style="{ insetInlineStart: `${tick.percent}%` }"
          >{{ tick.label }}</span
        >
      </div>
      <div
        @pointerdown="holdSlider"
        @pointerup="releaseSlider"
        @pointercancel="releaseSlider"
        @lostpointercapture="releaseSlider"
      >
        <SteppedSlider
          :modelValue="shownMs"
          :min="0"
          :max="timelineMs"
          :step="SEEK_STEP_MS"
          :disabled="isLocked || endMs === 0"
          :ariaLabel="t('songAnalyser.playbackPosition')"
          :pt="seekSliderPt"
          data-testid="choir-maker-position"
          @update:modelValue="handleSlide"
        />
      </div>
    </div>

    <TrackRow
      v-for="slotIndex in shownSlots"
      :key="slotIndex"
      :slotIndex="slotIndex"
      :track="tracks[slotIndex]"
      :sound="sounds[slotIndex]"
      :failure="failures[slotIndex]"
      :isChangingKey="changingSlots[slotIndex]"
      :copySlot="nextSlot"
      :canCopy="canCopy"
      :copySources="copySources"
      :isCopying="isCopying"
      :timelineMs="timelineMs"
      :playheadMs="shownMs"
      :color="trackColors[slotIndex]"
      :isPlayingAlone="soloSlot === slotIndex"
      :isHeard="
        soloSlot === null
          ? (tracks[slotIndex]?.isOn ?? false)
          : soloSlot === slotIndex
      "
      :recordingState="recordingSlot === slotIndex ? recordingState : 'idle'"
      :canRecord="canRecord"
      :countIn="countIn"
      :bpm="bpm"
      :beat="beat"
      :showNotes="showNotes"
      :sungNote="sungNote"
      :elapsedMs="elapsedMs"
      :isLocked="isLocked"
      @record="emit('record', slotIndex)"
      @stop="emit('stop')"
      @update="emit('update', slotIndex, $event)"
      @copy="handleCopy(slotIndex)"
      @copyFrom="emit('copyFrom', $event, slotIndex)"
      @remove="handleRemove(slotIndex)"
      @togglePlay="emit('togglePlay', slotIndex)"
    />
  </div>
</template>
