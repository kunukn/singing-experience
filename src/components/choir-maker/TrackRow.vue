<script setup lang="ts">
import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import RecordingClock from '@/components/song-analyser/RecordingClock.vue'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import type { NoteInfo } from '@/utils/noteUtils'

import { NO_BEAT } from './beat'
import BeatDots from './BeatDots.vue'
import BeatGridLines from './BeatGridLines.vue'
import TrackLane from './TrackLane.vue'
import { moveTrack, NUDGE_MS } from './trackTiming'
import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
  type TrackSettings,
  type TrackTiming,
} from './tracks'
import type { TrackSound } from './useTrackSounds'

/* 'opening': waiting for the mic; 'countIn': the numbers before
 * the singing */
export type TrackRecordingState = 'idle' | 'opening' | 'countIn' | 'recording'

type Props = {
  slotIndex: number
  track: Track | null
  sound: TrackSound | null
  hasFailed: boolean
  timelineMs: number
  playheadMs: number
  color: string
  isPlayingAlone: boolean
  /* Not dimmed: switched on, or playing alone */
  isHeard: boolean
  recordingState: TrackRecordingState
  /* The saved tracks, and those to sing along to, are ready */
  canRecord: boolean
  countIn: number | null
  bpm: number
  beat: number | null
  showNotes: boolean
  sungNote: NoteInfo | null
  elapsedMs: number
  /* Something is being recorded, here or in another row */
  isLocked: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  record: []
  stop: []
  update: [changes: Partial<TrackSettings>]
  remove: []
  togglePlay: []
}>()

const VOLUME_STEP = 0.05
/* The furthest a track can be moved, for the widest the readout gets */
const WIDEST_OFFSET_MS = 60_000

const { t, locale } = useI18n()

/* Where the track is while it is dragged. The timeline and the sound follow
 * once it is let go. */
const draft = shallowRef<TrackTiming | null>(null)
const settings = computed(() => props.track ?? DEFAULT_TRACK_SETTINGS)
const timing = computed<TrackTiming>(() => draft.value ?? settings.value)

function commitTiming({ offsetMs, trim }: TrackTiming) {
  draft.value = null
  emit('update', { offsetMs, trim })
}

/* Through moveTrack, so a nudge stops where a drag does */
function nudge(deltaMs: number) {
  if (!props.sound) return

  commitTiming(
    moveTrack(
      timing.value,
      props.sound.durationMs,
      timing.value.offsetMs + deltaMs,
    ),
  )
}

const number = computed(() =>
  new Intl.NumberFormat(locale.value).format(props.slotIndex + 1),
)
const name = computed(() => t('choirMaker.track', { number: number.value }))
const playLabel = computed(() =>
  t(props.isPlayingAlone ? 'choirMaker.pauseAlone' : 'choirMaker.playAlone', {
    track: name.value,
  }),
)

/* Two decimals: a nudge is a hundredth of a second */
const secondsFormat = computed(
  () =>
    new Intl.NumberFormat(locale.value, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'narrow',
      signDisplay: 'exceptZero',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
)
const formatSeconds = (ms: number) => secondsFormat.value.format(ms / 1000)
const volumeFormat = computed(
  () => new Intl.NumberFormat(locale.value, { style: 'percent' }),
)
const volumeSliderPt = computed(() => ({
  handle: {
    'aria-valuetext': volumeFormat.value.format(settings.value.volume),
  },
}))

const isRecordingHere = computed(
  () =>
    props.recordingState === 'countIn' || props.recordingState === 'recording',
)

/* One button that turns from Record into Stop, so focus stays on it. Not
 * PrimeVue's loading while the mic opens: that disables it, which drops focus. */
function handleRecordButton() {
  if (isRecordingHere.value) emit('stop')
  else if (props.recordingState === 'idle') emit('record')
}

/* The button goes as its track arrives, and the track's controls go with
 * Remove. Focus moves to what took their place. */
const row = useTemplateRef<HTMLElement>('row')
watch(
  () => props.track !== null,
  async (isFilled) => {
    const focused = document.activeElement
    if (!row.value?.contains(focused)) return

    await nextTick()
    row.value
      ?.querySelector<HTMLElement>(
        isFilled ? 'input[role="switch"]' : '[data-track-record]',
      )
      ?.focus()
  },
  { flush: 'pre' },
)
</script>

<template>
  <div
    ref="row"
    role="group"
    :aria-label="name"
    class="col-span-full grid grid-cols-subgrid items-center gap-y-2"
    :data-testid="`track-${slotIndex}`"
    :data-filled="track !== null"
    :data-state="recordingState"
  >
    <!-- The number is outside the stack, so it stays put when the row goes from
         empty to filled -->
    <div class="flex items-center gap-2">
      <span class="text-sm tabular-nums" aria-hidden="true">{{ number }}</span>
      <div class="grid items-center">
        <!-- In place from the start, though hidden, so the lanes keep their
             width when the first track arrives -->
        <div
          class="col-start-1 row-start-1 flex flex-wrap items-center gap-x-1 gap-y-2 md:gap-x-3"
          :class="{ invisible: !track }"
        >
          <div class="flex items-center gap-2">
            <PrimeToggleSwitch
              :modelValue="settings.isOn"
              :disabled="isLocked"
              :aria-label="name"
              :data-testid="`track-on-${slotIndex}`"
              @update:modelValue="(isOn: boolean) => emit('update', { isOn })"
            />
            <!-- In the track's colour, so it also says which lane is whose. 1px
                 right, as the big Play button. -->
            <PrimeButton
              :icon="isPlayingAlone ? 'pi pi-pause' : 'pi pi-play'"
              :iconClass="isPlayingAlone ? undefined : 'translate-x-px'"
              severity="secondary"
              text
              rounded
              size="small"
              :style="{ color }"
              :disabled="isLocked || !sound"
              :aria-label="playLabel"
              :title="playLabel"
              :data-playing="isPlayingAlone"
              data-testid="track-play"
              @click="emit('togglePlay')"
            />
          </div>

          <div class="flex items-center gap-3">
            <!-- Hidden on phones, where the row only just fits on one line -->
            <VolumeIcon
              :waves="settings.volume === 0 ? 0 : settings.volume > 0.5 ? 2 : 1"
              class="size-4 shrink-0 text-(--p-text-muted-color) max-xs:hidden"
              aria-hidden="true"
            />
            <SteppedSlider
              class="w-14 md:w-16"
              :modelValue="settings.volume"
              :min="0"
              :max="1"
              :step="VOLUME_STEP"
              :disabled="isLocked"
              :ariaLabel="t('choirMaker.volume', { track: name })"
              :pt="volumeSliderPt"
              @update:modelValue="
                (volume: number) => emit('update', { volume })
              "
            />
          </div>

          <!-- Together, so on a narrow phone the bin never wraps alone -->
          <div class="flex items-center gap-1 md:gap-3">
            <div class="flex items-center">
              <PrimeButton
                icon="pi pi-minus"
                severity="secondary"
                text
                rounded
                size="small"
                :disabled="isLocked || !sound"
                :aria-label="t('choirMaker.earlier', { track: name })"
                :title="t('choirMaker.earlier', { track: name })"
                data-testid="track-earlier"
                @click="nudge(-NUDGE_MS)"
              />
              <span
                class="grid text-center text-xs text-(--p-text-muted-color) tabular-nums"
              >
                <span
                  v-for="ms in [-WIDEST_OFFSET_MS, WIDEST_OFFSET_MS]"
                  :key="ms"
                  class="invisible col-start-1 row-start-1"
                  aria-hidden="true"
                  >{{ formatSeconds(ms) }}</span
                >
                <span
                  class="col-start-1 row-start-1"
                  dir="ltr"
                  data-testid="track-offset"
                  >{{ formatSeconds(timing.offsetMs) }}</span
                >
              </span>
              <PrimeButton
                icon="pi pi-plus"
                severity="secondary"
                text
                rounded
                size="small"
                :disabled="isLocked || !sound"
                :aria-label="t('choirMaker.later', { track: name })"
                :title="t('choirMaker.later', { track: name })"
                data-testid="track-later"
                @click="nudge(NUDGE_MS)"
              />
            </div>

            <PrimeButton
              icon="pi pi-trash"
              severity="secondary"
              text
              rounded
              size="small"
              :pt="LARGE_SMALL_BUTTON_ICON_PT"
              :disabled="isLocked"
              :aria-label="t('choirMaker.remove', { track: name })"
              :title="t('choirMaker.remove', { track: name })"
              data-testid="track-remove"
              @click="emit('remove')"
            />
          </div>
        </div>

        <div
          v-if="!track"
          class="col-start-1 row-start-1 flex items-center gap-3 max-xs:gap-2"
        >
          <PrimeButton
            :label="t(isRecordingHere ? 'generic.stop' : 'songAnalyser.record')"
            :icon="
              isRecordingHere
                ? undefined
                : recordingState === 'opening'
                  ? 'pi pi-spinner pi-spin'
                  : 'pi pi-circle-fill'
            "
            size="small"
            severity="danger"
            rounded
            :disabled="(isLocked || !canRecord) && recordingState === 'idle'"
            :aria-busy="recordingState === 'opening'"
            data-track-record
            data-testid="track-record"
            @click="handleRecordButton"
          />
          <RecordingClock
            v-if="recordingState === 'recording'"
            :elapsedMs="elapsedMs"
          />
          <BeatDots v-if="isRecordingHere && bpm !== NO_BEAT" :beat="beat" />
        </div>
      </div>
    </div>

    <!-- The side padding is a handle wide: one at 0:00 has to fit too -->
    <div
      class="relative h-14 overflow-hidden rounded-md bg-(--p-surface-100) px-3 dark:bg-(--p-surface-800)"
      data-testid="track-lane"
    >
      <div class="relative h-full">
        <BeatGridLines
          v-if="bpm !== NO_BEAT"
          :bpm="bpm"
          :timelineMs="timelineMs"
        />
        <TrackLane
          v-if="track && sound"
          :timing="timing"
          :sound="sound"
          :timelineMs="timelineMs"
          :color="color"
          :isOn="isHeard"
          :isLocked="isLocked"
          :name="name"
          :formatSeconds="formatSeconds"
          @preview="draft = $event"
          @commit="commitTiming"
          @cancel="draft = null"
        />
        <p
          v-else-if="hasFailed"
          role="alert"
          class="flex h-full items-center text-sm text-(--p-red-400)"
        >
          {{ t('choirMaker.trackFailed') }}
        </p>
        <div
          v-if="recordingState === 'recording'"
          class="absolute inset-y-0 start-0 bg-(--p-red-500)/25"
          :style="{ width: `${(playheadMs / timelineMs) * 100}%` }"
        />
        <div
          class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-(--p-text-color) rtl:translate-x-1/2"
          :style="{ insetInlineStart: `${(playheadMs / timelineMs) * 100}%` }"
          data-testid="track-playhead"
        />
        <!-- The note shows from the count-in on, to find it before the take.
             It stays in the middle as the take starts, with the count beside
             it, so the singer's eyes stay put. -->
        <div
          v-if="isRecordingHere"
          class="pointer-events-none absolute inset-0 grid items-center"
          :class="
            showNotes ? 'grid-cols-[1fr_auto_1fr]' : 'justify-items-center'
          "
        >
          <span
            v-if="recordingState === 'countIn'"
            class="text-3xl font-semibold tabular-nums"
            :class="{ 'justify-self-end pe-3': showNotes }"
            aria-live="assertive"
            data-testid="track-count-in"
            >{{ countIn }}</span
          >
          <!-- On a solid ground: the pitch colours don't read on the red -->
          <LiveNoteReadout
            v-if="showNotes"
            :noteInfo="sungNote"
            class="col-start-2 rounded-full bg-(--p-content-background) px-3 py-0.5"
          />
        </div>
      </div>
    </div>
  </div>
</template>
