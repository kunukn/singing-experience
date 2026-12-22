<script setup lang="ts">
import { formatClock } from '@/components/song-analyser/recorderFormat'
import type { NoteInfo } from '@/utils/noteUtils'
import { voiceTypeColor } from '@/utils/pitchColors'

import TrackRow, { type TrackRecordingState } from './TrackRow.vue'
import { TIMELINE_PARTS, timelineLengthMs } from './trackTiming'
import type { Track, TrackSettings } from './tracks'
import type { TrackSound } from './useTrackSounds'

/*
 * The tracks under one ruler. They share a time scale, so sounds that line up
 * on screen are heard together, and one playhead runs through all of them.
 */
type Props = {
  tracks: readonly (Track | null)[]
  sounds: readonly (TrackSound | null)[]
  failedSlots: readonly boolean[]
  /* Where the last sound ends */
  endMs: number
  playheadMs: number
  /* The track playing alone */
  soloSlot: number | null
  recordingSlot: number | null
  recordingState: TrackRecordingState
  canRecord: boolean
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
  remove: [slotIndex: number]
  seek: [ms: number]
  togglePlay: [slotIndex: number]
}>()

/* Stops of the voice palette, ordered so neighbouring tracks look different.
 * Not its red, which means recording here: the last track is pink instead. */
const TRACK_COLOR_INDEXES = [5, 1, 3, 2, 4]
const SEEK_STEP_MS = 100

const { t } = useI18n()
const { isDark } = useDarkMode()

const trackColors = computed(() => [
  ...TRACK_COLOR_INDEXES.map((index) => voiceTypeColor(index, isDark.value)),
  isDark.value ? 'var(--p-pink-400)' : 'var(--p-pink-600)',
])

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
const shownSlots = computed(() => {
  const nextSlot = props.tracks.indexOf(null)

  return [...props.tracks.keys()].filter(
    (slot) => props.tracks[slot] !== null || slot === nextSlot,
  )
})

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
      :hasFailed="failedSlots[slotIndex]"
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
      @remove="handleRemove(slotIndex)"
      @togglePlay="emit('togglePlay', slotIndex)"
    />
  </div>
</template>
