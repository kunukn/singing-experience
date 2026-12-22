<script setup lang="ts">
import type { MenuItem } from 'primevue/menuitem'

import LiveWaveform from '@/components/song-analyser/LiveWaveform.vue'
import {
  formatClock,
  formatFileSize,
} from '@/components/song-analyser/recorderFormat'
import {
  MAX_RECORDING_MS,
  type RecordingStopReason,
} from '@/components/song-analyser/useVoiceRecorder'

import type { LayerRecordingState } from './LayerRow.vue'
import { type Layer, type LayerSettings, MAX_LAYERS } from './layers'
import LayerTracks from './LayerTracks.vue'
import type { useLayerRecording } from './useLayerRecording'
import type { LayersPlayer } from './useLayersPlayer'
import { useMixDownload } from './useMixDownload'

type Props = {
  layers: readonly (Layer | null)[]
  player: LayersPlayer
  /* Left out on the test page, which never touches the microphone */
  recording?: ReturnType<typeof useLayerRecording>
  /* How the newest take ended, if not by pressing Stop */
  stopReason?: RecordingStopReason | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  record: [slotIndex: number]
  update: [slotIndex: number, changes: Partial<LayerSettings>]
  remove: [slotIndex: number]
}>()

const shouldHearTracks = defineModel<boolean>('shouldHearTracks', {
  required: true,
})

const { t, locale } = useI18n()
const { isSaveRecordingsEnabled } = useSettings()

/* Neither changes identity while the page is open */
const { player, recording } = props

const {
  isMaking,
  hasFailed: hasDownloadFailed,
  canDownload,
  sizes,
  download,
} = useMixDownload(() => player.tracks.value)

const recordingState = computed<LayerRecordingState>(() => {
  if (!recording || recording.slot.value === null) return 'idle'
  if (recording.status.value === 'recording') return 'recording'

  return recording.countIn.value === null ? 'opening' : 'countIn'
})
const isBusy = computed(() => recordingState.value !== 'idle')
const playheadMs = computed(() =>
  isBusy.value ? recording!.positionMs.value : player.positionMs.value,
)
const hasTracks = computed(() => props.layers.some((layer) => layer !== null))
const canPlay = computed(
  () => player.endMs.value > 0 && !player.isReading.value && !isBusy.value,
)

const hint = computed(() =>
  [
    t('voiceLayers.hint', {
      count: new Intl.NumberFormat(locale.value).format(MAX_LAYERS),
      seconds: new Intl.NumberFormat(locale.value).format(
        MAX_RECORDING_MS / 1000,
      ),
    }),
    t(
      isSaveRecordingsEnabled.value
        ? 'voiceLayers.saved'
        : 'voiceLayers.memoryOnly',
    ),
  ].join('\n'),
)
const stopMessageKey = computed(() => {
  if (isBusy.value) return null
  if (props.stopReason === 'limit') return 'songAnalyser.stopped.limit'
  if (props.stopReason === 'interrupted') {
    return 'songAnalyser.stopped.interrupted'
  }

  return null
})

const timeLabel = computed(() =>
  t('songAnalyser.recordingTime', {
    elapsed: formatClock(playheadMs.value),
    /* A take can run past the other tracks while it is recorded */
    max: formatClock(Math.max(player.endMs.value, playheadMs.value)),
  }),
)
/* The triangle's weight sits left of its box: 1px right looks centred.
 * Physical, not logical: the icon points right in RTL too. */
const playIconClass = computed(() =>
  player.isPlaying.value ? undefined : 'translate-x-px',
)

/* One tap, not a jump then Play: play() must run inside the tap */
function playFromStart() {
  player.seekTo(0)
  if (!player.isPlaying.value) player.play()
}

const downloadMenu = useTemplateRef('downloadMenu')
const downloadItems = computed<MenuItem[]>(() => [
  {
    label: t('songAnalyser.downloadWithSize', {
      size: formatFileSize(sizes.value.wav, locale.value),
    }),
    command: () => void download('wav'),
  },
  {
    label: t('songAnalyser.smallFileEstimate', {
      size: formatFileSize(sizes.value.small, locale.value),
    }),
    command: () => void download('small'),
  },
])
</script>

<template>
  <div
    class="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4"
    data-testid="voice-layers-display"
    :data-state="recordingState"
  >
    <p class="text-sm whitespace-pre-line text-(--p-text-muted-color)">
      {{ hint }}
    </p>

    <div class="flex flex-wrap items-center gap-3">
      <PrimeButton
        :icon="player.isPlaying.value ? 'pi pi-pause' : 'pi pi-play'"
        :iconClass="playIconClass"
        :aria-label="
          t(player.isPlaying.value ? 'generic.pause' : 'generic.play')
        "
        :disabled="!canPlay"
        size="small"
        severity="success"
        rounded
        data-testid="layers-play"
        :data-playing="player.isPlaying.value"
        @click="player.isPlaying.value ? player.pause() : player.play()"
      />
      <PrimeButton
        icon="pi pi-replay"
        :aria-label="t('songAnalyser.playFromStart')"
        :disabled="
          !canPlay || (!player.isPlaying.value && player.positionMs.value === 0)
        "
        size="small"
        severity="secondary"
        text
        rounded
        class="-ms-2"
        data-testid="layers-play-from-start"
        @click="playFromStart"
      />
      <span
        class="text-sm whitespace-nowrap text-(--p-text-muted-color) tabular-nums"
        data-testid="layers-time"
        >{{ timeLabel }}</span
      >
      <ToggleIconButton
        v-model="shouldHearTracks"
        control="hearTracks"
        labelFrom="always"
        :disabled="isBusy"
        data-testid="layers-hear-tracks"
      />
      <PrimeButton
        :label="t('songAnalyser.download')"
        icon="pi pi-download"
        size="small"
        severity="secondary"
        rounded
        :loading="isMaking"
        :disabled="!canDownload || isBusy || isMaking"
        aria-haspopup="menu"
        data-testid="layers-download"
        @click="downloadMenu?.toggle($event)"
      />
      <PrimeMenu ref="downloadMenu" :model="downloadItems" popup />
    </div>

    <!-- Kept in place when hidden, so the toggle doesn't move the tracks -->
    <p
      class="-mt-3 text-xs text-(--p-text-muted-color)"
      :class="{ invisible: !shouldHearTracks }"
    >
      {{ t('voiceLayers.headphones') }}
    </p>

    <p
      v-if="recording?.errorKey.value"
      role="alert"
      class="text-sm text-(--p-red-400)"
      data-testid="layers-error"
    >
      {{ t(recording.errorKey.value) }}
    </p>
    <p
      v-if="stopMessageKey"
      class="text-sm text-(--p-text-muted-color)"
      data-testid="layers-stop-message"
    >
      {{ t(stopMessageKey) }}
    </p>
    <p
      v-if="hasDownloadFailed"
      role="alert"
      class="text-sm text-(--p-red-400)"
      data-testid="layers-download-error"
    >
      {{ t('voiceLayers.downloadFailed') }}
    </p>

    <LayerTracks
      :layers="layers"
      :sounds="player.sounds.value"
      :failedSlots="player.failedSlots.value"
      :endMs="player.endMs.value"
      :playheadMs="playheadMs"
      :recordingSlot="recording?.slot.value ?? null"
      :recordingState="recordingState"
      :countIn="recording?.countIn.value ?? null"
      :elapsedMs="recording?.elapsedMs.value ?? 0"
      @record="emit('record', $event)"
      @stop="recording?.stop()"
      @update="(slotIndex, changes) => emit('update', slotIndex, changes)"
      @remove="emit('remove', $event)"
      @seek="player.seekTo"
    />

    <!-- Below the tracks, so it moves nothing as it comes and goes -->
    <LiveWaveform
      v-if="isBusy && recording?.liveStream.value"
      :stream="recording.liveStream.value"
      :showNotes="false"
    />
    <p v-else-if="hasTracks" class="text-xs text-(--p-text-muted-color)">
      {{ t('voiceLayers.moveHint') }}
    </p>
  </div>
</template>
