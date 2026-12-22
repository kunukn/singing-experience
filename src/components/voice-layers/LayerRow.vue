<script setup lang="ts">
import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import RecordingClock from '@/components/song-analyser/RecordingClock.vue'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import type { NoteInfo } from '@/utils/noteUtils'

import { NO_BEAT } from './beat'
import BeatDots from './BeatDots.vue'
import BeatGridLines from './BeatGridLines.vue'
import LayerLane from './LayerLane.vue'
import { moveLayer, NUDGE_MS } from './layerTiming'
import {
  DEFAULT_LAYER_SETTINGS,
  type Layer,
  type LayerSettings,
  type LayerTiming,
} from './layers'
import type { LayerSound } from './useLayerSounds'

/* 'opening': waiting for the mic; 'countIn': the numbers before
 * the singing */
export type LayerRecordingState = 'idle' | 'opening' | 'countIn' | 'recording'

type Props = {
  slotIndex: number
  layer: Layer | null
  sound: LayerSound | null
  hasFailed: boolean
  timelineMs: number
  playheadMs: number
  color: string
  isPlayingAlone: boolean
  /* Not dimmed: switched on, or playing alone */
  isHeard: boolean
  recordingState: LayerRecordingState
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
  update: [changes: Partial<LayerSettings>]
  remove: []
  togglePlay: []
}>()

const VOLUME_STEP = 0.05
/* The furthest a track can be moved, for the widest the readout gets */
const WIDEST_OFFSET_MS = 60_000

const { t, locale } = useI18n()

/* Where the track is while it is dragged. The timeline and the sound follow
 * once it is let go. */
const draft = shallowRef<LayerTiming | null>(null)
const settings = computed(() => props.layer ?? DEFAULT_LAYER_SETTINGS)
const timing = computed<LayerTiming>(() => draft.value ?? settings.value)

function commitTiming({ offsetMs, trim }: LayerTiming) {
  draft.value = null
  emit('update', { offsetMs, trim })
}

/* Through moveLayer, so a nudge stops where a drag does */
function nudge(deltaMs: number) {
  if (!props.sound) return

  commitTiming(
    moveLayer(
      timing.value,
      props.sound.durationMs,
      timing.value.offsetMs + deltaMs,
    ),
  )
}

const number = computed(() =>
  new Intl.NumberFormat(locale.value).format(props.slotIndex + 1),
)
const name = computed(() => t('voiceLayers.track', { number: number.value }))
const playLabel = computed(() =>
  t(props.isPlayingAlone ? 'voiceLayers.pauseAlone' : 'voiceLayers.playAlone', {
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
  () => props.layer !== null,
  async (isFilled) => {
    const focused = document.activeElement
    if (!row.value?.contains(focused)) return

    await nextTick()
    row.value
      ?.querySelector<HTMLElement>(
        isFilled ? 'input[role="switch"]' : '[data-layer-record]',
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
    :data-testid="`layer-${slotIndex}`"
    :data-filled="layer !== null"
    :data-state="recordingState"
  >
    <div class="grid items-center">
      <!-- In place from the start, though hidden, so the lanes keep their
           width when the first track arrives -->
      <div
        class="col-start-1 row-start-1 flex flex-wrap items-center gap-x-1 gap-y-2 md:gap-x-3"
        :class="{ invisible: !layer }"
      >
        <div class="flex items-center gap-2">
          <PrimeToggleSwitch
            :modelValue="settings.isOn"
            :disabled="isLocked"
            :aria-label="name"
            :data-testid="`layer-on-${slotIndex}`"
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
            data-testid="layer-play"
            @click="emit('togglePlay')"
          />
          <span class="text-sm tabular-nums" aria-hidden="true">{{
            number
          }}</span>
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
            :ariaLabel="t('voiceLayers.volume', { track: name })"
            :pt="volumeSliderPt"
            @update:modelValue="(volume: number) => emit('update', { volume })"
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
              :aria-label="t('voiceLayers.earlier', { track: name })"
              :title="t('voiceLayers.earlier', { track: name })"
              data-testid="layer-earlier"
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
                data-testid="layer-offset"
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
              :aria-label="t('voiceLayers.later', { track: name })"
              :title="t('voiceLayers.later', { track: name })"
              data-testid="layer-later"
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
            :aria-label="t('voiceLayers.remove', { track: name })"
            :title="t('voiceLayers.remove', { track: name })"
            data-testid="layer-remove"
            @click="emit('remove')"
          />
        </div>
      </div>

      <div
        v-if="!layer"
        class="col-start-1 row-start-1 flex items-center gap-3 max-xs:gap-2"
      >
        <span class="text-sm tabular-nums" aria-hidden="true">{{
          number
        }}</span>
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
          data-layer-record
          data-testid="layer-record"
          @click="handleRecordButton"
        />
        <RecordingClock
          v-if="recordingState === 'recording'"
          :elapsedMs="elapsedMs"
        />
        <BeatDots v-if="isRecordingHere && bpm !== NO_BEAT" :beat="beat" />
      </div>
    </div>

    <!-- The side padding is a handle wide: one at 0:00 has to fit too -->
    <div
      class="relative h-14 overflow-hidden rounded-md bg-(--p-surface-100) px-3 dark:bg-(--p-surface-800)"
      data-testid="layer-lane"
    >
      <div class="relative h-full">
        <BeatGridLines
          v-if="bpm !== NO_BEAT"
          :bpm="bpm"
          :timelineMs="timelineMs"
        />
        <LayerLane
          v-if="layer && sound"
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
          {{ t('voiceLayers.trackFailed') }}
        </p>
        <div
          v-if="recordingState === 'recording'"
          class="absolute inset-y-0 start-0 bg-(--p-red-500)/25"
          :style="{ width: `${(playheadMs / timelineMs) * 100}%` }"
        />
        <span
          v-if="recordingState === 'countIn'"
          class="absolute inset-0 grid place-items-center text-3xl font-semibold tabular-nums"
          aria-live="assertive"
          data-testid="layer-count-in"
          >{{ countIn }}</span
        >
        <div
          class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-(--p-text-color) rtl:translate-x-1/2"
          :style="{ insetInlineStart: `${(playheadMs / timelineMs) * 100}%` }"
          data-testid="layer-playhead"
        />
        <!-- Where the count-in was, so the singer's eyes stay put. On a solid
             ground: the pitch colours don't read on the red. -->
        <div
          v-if="recordingState === 'recording' && showNotes"
          class="pointer-events-none absolute inset-0 grid place-items-center"
        >
          <LiveNoteReadout
            :noteInfo="sungNote"
            class="rounded-full bg-(--p-content-background) px-3 py-0.5"
          />
        </div>
      </div>
    </div>
  </div>
</template>
