<script setup lang="ts">
import type { MenuItem } from 'primevue/menuitem'

import CopyFromButton from '@/components/copy-from/CopyFromButton.vue'
import type { CopySource } from '@/components/copy-from/useCopyFrom'
import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import RecordingClock from '@/components/song-analyser/RecordingClock.vue'
import { useTransposeLabels } from '@/components/voice-effects/useTransposeLabels'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import { programControls } from '@/constants/programControls'
import type { NoteInfo } from '@/utils/noteUtils'

import { BEATS_PER_BAR, NO_BEAT } from './beat'
import BeatGridLines from './BeatGridLines.vue'
import TrackKeyPopover from './TrackKeyPopover.vue'
import TrackLane from './TrackLane.vue'
import {
  joinPart,
  movePart,
  NUDGE_MS,
  partPosition,
  splitTrack,
} from './trackTiming'
import {
  DEFAULT_TRACK_SETTINGS,
  type Track,
  type TrackSettings,
  type TrackTiming,
} from './tracks'
import type { TrackFailure, TrackSound } from './useTrackSounds'

/* 'opening': waiting for the mic; 'countIn': the numbers before
 * the singing */
export type TrackRecordingState = 'idle' | 'opening' | 'countIn' | 'recording'

type Props = {
  slotIndex: number
  track: Track | null
  sound: TrackSound | null
  failure: TrackFailure | null
  /* The sound is still in the key before, or not autotuned yet */
  isChangingKey: boolean
  /* The empty slot a copy goes to. null: all are taken. */
  copySlot: number | null
  /* Saved tracks are in, so the empty slot is really empty */
  canCopy: boolean
  /* What can be copied here from other programs, into an empty slot */
  copySources?: readonly CopySource[]
  isCopying?: boolean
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

const props = withDefaults(defineProps<Props>(), { copySources: () => [] })

const emit = defineEmits<{
  record: []
  stop: []
  update: [changes: Partial<TrackSettings>]
  copy: []
  copyFrom: [source: CopySource]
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

function commitTiming({ offsetMs, trim, splits }: TrackTiming) {
  draft.value = null
  emit('update', { offsetMs, trim, splits })
}

/* The part the buttons move. The first one is the whole track. */
const pickedPart = ref(0)
const selectedPart = computed(() =>
  Math.min(pickedPart.value, timing.value.splits.length),
)
watch(
  () => props.track?.take,
  () => (pickedPart.value = 0),
)
const selectedPosition = computed(() =>
  partPosition(timing.value, selectedPart.value),
)

/* Through movePart, so a nudge stops where a drag does */
function nudge(deltaMs: number) {
  if (!props.sound) return

  commitTiming(
    movePart(
      timing.value,
      props.sound.durationMs,
      selectedPart.value,
      selectedPosition.value + deltaMs,
    ),
  )
}

const splitAtPlayhead = () =>
  props.sound &&
  splitTrack(timing.value, props.sound.durationMs, props.playheadMs)
const canSplit = computed(() => splitAtPlayhead() !== null)

function split() {
  const result = splitAtPlayhead()
  if (!result) return

  commitTiming(result.timing)
  pickedPart.value = result.partIndex
}

function join() {
  if (!props.sound || selectedPart.value === 0) return

  const joined = joinPart(
    timing.value,
    props.sound.durationMs,
    selectedPart.value,
  )
  pickedPart.value = selectedPart.value - 1
  commitTiming(joined)
}

const formatNumber = (slotIndex: number) =>
  new Intl.NumberFormat(locale.value).format(slotIndex + 1)
const number = computed(() => formatNumber(props.slotIndex))
const name = computed(() => t('choirMaker.track', { number: number.value }))
const partName = (partIndex: number) =>
  timing.value.splits.length === 0
    ? name.value
    : t('choirMaker.part', {
        track: name.value,
        number: formatNumber(partIndex),
      })
const earlierLabel = computed(() =>
  t('choirMaker.earlier', { track: partName(selectedPart.value) }),
)
const laterLabel = computed(() =>
  t('choirMaker.later', { track: partName(selectedPart.value) }),
)
const moreLabel = computed(() => t('choirMaker.more', { track: name.value }))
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

const { formatSigned, describeTranspose } = useTransposeLabels()
/* What was done to the voice, for the badge in the lane */
const tuningLabel = computed(() => {
  const { isAutotuneOn, transpose } = settings.value

  return new Intl.ListFormat(locale.value, { type: 'unit' }).format([
    ...(isAutotuneOn ? [t('voiceEffects.autotune')] : []),
    ...(transpose === 0 ? [] : [describeTranspose(transpose)]),
  ])
})
const FAILURE_KEYS = {
  take: 'choirMaker.trackFailed',
  autotune: 'choirMaker.autotuneFailed',
  key: 'choirMaker.keyFailed',
} as const satisfies Record<TrackFailure, string>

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

/* In a menu: on a phone the row has no room for a button each. It opens outside
 * the row and doesn't always hand the focus back, which has to be in the row
 * before the track goes. */
const menu = useTemplateRef('menu')
const menuButton = useTemplateRef<HTMLElement>('menuButton')
const fromMenu = (action: () => void) => () => {
  menuButton.value?.querySelector('button')?.focus({ preventScroll: true })
  action()
}
const keyPopover = useTemplateRef('keyPopover')
function openKeyPopover(event: Event) {
  if (menuButton.value) keyPopover.value?.show(event, menuButton.value)
}
/* Closing takes the focused control with it */
function focusMenuButton() {
  if (document.activeElement !== document.body) return

  menuButton.value?.querySelector('button')?.focus({ preventScroll: true })
}
const menuItems = computed<MenuItem[]>(() => [
  {
    label:
      props.copySlot === null
        ? t('choirMaker.copyFull')
        : t('choirMaker.copy', { number: formatNumber(props.copySlot) }),
    icon: 'pi pi-copy',
    disabled: props.copySlot === null || !props.canCopy,
    command: fromMenu(() => emit('copy')),
  },
  {
    label: t('choirMaker.changeKey'),
    icon: 'pi pi-sort-alt',
    command: ({ originalEvent }) =>
      fromMenu(() => openKeyPopover(originalEvent))(),
  },
  {
    label: t(
      settings.value.isAutotuneOn
        ? 'choirMaker.autotuneOff'
        : 'choirMaker.autotuneOn',
    ),
    icon: programControls.autotune.icon,
    command: fromMenu(() =>
      emit('update', { isAutotuneOn: !settings.value.isAutotuneOn }),
    ),
  },
  {
    /* Says what to do first: the playhead starts at 0:00, where there is
     * nothing to split off */
    label: t(canSplit.value ? 'choirMaker.split' : 'choirMaker.splitWhere'),
    icon: 'pi pi-arrows-h',
    disabled: !canSplit.value,
    command: fromMenu(split),
  },
  {
    label: t('choirMaker.join'),
    icon: 'pi pi-link',
    disabled: selectedPart.value === 0,
    command: fromMenu(join),
  },
  {
    label: t('choirMaker.remove', { track: name.value }),
    icon: 'pi pi-trash',
    command: fromMenu(() => emit('remove')),
  },
])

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

          <!-- Together, so on a narrow phone the menu never wraps alone -->
          <div class="flex items-center gap-1 md:gap-3">
            <div class="flex items-center">
              <PrimeButton
                icon="pi pi-minus"
                severity="secondary"
                text
                rounded
                size="small"
                :disabled="isLocked || !sound"
                :aria-label="earlierLabel"
                :title="earlierLabel"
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
                  >{{ formatSeconds(selectedPosition) }}</span
                >
              </span>
              <PrimeButton
                icon="pi pi-plus"
                severity="secondary"
                text
                rounded
                size="small"
                :disabled="isLocked || !sound"
                :aria-label="laterLabel"
                :title="laterLabel"
                data-testid="track-later"
                @click="nudge(NUDGE_MS)"
              />
            </div>

            <span ref="menuButton" class="flex">
              <PrimeButton
                icon="pi pi-ellipsis-v"
                severity="secondary"
                text
                rounded
                size="small"
                :pt="LARGE_SMALL_BUTTON_ICON_PT"
                :disabled="isLocked"
                :aria-label="moreLabel"
                :title="moreLabel"
                aria-haspopup="menu"
                data-testid="track-menu-button"
                @click="menu?.toggle($event)"
              />
            </span>
            <PrimeMenu
              ref="menu"
              :model="menuItems"
              popup
              data-testid="track-menu"
            />
            <TrackKeyPopover
              ref="keyPopover"
              :modelValue="settings.transpose"
              :title="t('choirMaker.keyOf', { track: name })"
              :disabled="isLocked"
              @update:modelValue="
                (transpose: number) => emit('update', { transpose })
              "
              @hide="focusMenuButton"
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
          <CopyFromButton
            v-if="!isRecordingHere && copySources.length > 0"
            :sources="copySources"
            :isCopying="isCopying"
            :disabled="isLocked || (!canCopy && !isCopying)"
            @copyFrom="emit('copyFrom', $event)"
          />
          <RecordingClock
            v-if="recordingState === 'recording'"
            :elapsedMs="elapsedMs"
          />
          <BeatDots
            v-if="isRecordingHere && bpm !== NO_BEAT"
            :beat="beat"
            :beatsPerBar="BEATS_PER_BAR"
          />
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
          :selectedPart="selectedPart"
          :name="name"
          :partName="partName"
          :formatSeconds="formatSeconds"
          @preview="draft = $event"
          @commit="commitTiming"
          @cancel="draft = null"
          @selectPart="pickedPart = $event"
        />
        <p
          v-else-if="failure"
          role="alert"
          class="flex h-full items-center text-sm text-(--app-red-text)"
        >
          {{ t(FAILURE_KEYS[failure]) }}
        </p>
        <span
          v-if="tuningLabel"
          role="img"
          class="pointer-events-none absolute end-0 top-0.5 flex items-center gap-1 rounded-sm bg-(--p-content-background) px-1 text-xs tabular-nums"
          :aria-label="tuningLabel"
          :data-changing="isChangingKey"
          :data-autotuned="settings.isAutotuneOn"
          data-testid="track-key"
        >
          <i
            v-if="isChangingKey"
            class="pi pi-spinner pi-spin text-[0.625rem]"
          />
          <i
            v-if="settings.isAutotuneOn"
            class="text-[0.625rem] leading-4"
            :class="programControls.autotune.icon"
          />
          <span v-if="settings.transpose !== 0" dir="ltr">{{
            formatSigned(settings.transpose)
          }}</span>
        </span>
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
