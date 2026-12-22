<script setup lang="ts">
import type { MenuItem } from 'primevue/menuitem'

import { useShowLiveNotes } from '@/components/song-analyser/liveNotesSetting'
import LiveNoteReadout from '@/components/song-analyser/LiveNoteReadout.vue'
import LiveWaveform from '@/components/song-analyser/LiveWaveform.vue'
import {
  formatClock,
  formatFileSize,
} from '@/components/song-analyser/recorderFormat'
import {
  MAX_RECORDING_MS,
  type RecordingStopReason,
} from '@/components/song-analyser/useVoiceRecorder'
import type { SoundLevel } from '@/components/song-analyser/voiceVolume'
import VolumeBar from '@/components/song-analyser/VolumeBar.vue'
import type { NoteInfo } from '@/utils/noteUtils'

import { ALLOWED_BPMS, NO_BEAT } from './beat'
import type { LayerRecordingState } from './LayerRow.vue'
import { type Layer, type LayerSettings, MAX_LAYERS } from './layers'
import LayerTracks from './LayerTracks.vue'
import type { useLayerRecording } from './useLayerRecording'
import type { LayersPlayer } from './useLayersPlayer'
import { useMixDownload } from './useMixDownload'

type Props = {
  layers: readonly (Layer | null)[]
  /* Saved tracks are still coming in */
  isRestoring?: boolean
  player: LayersPlayer
  /* Left out on the test page, which never touches the microphone */
  recording?: ReturnType<typeof useLayerRecording>
  /* How the newest take ended, if not by pressing Stop */
  stopReason?: RecordingStopReason | null
  /* What "See my voice" hears before recording */
  previewNote?: NoteInfo | null
  /* Left out on the test page, which then has no "See my voice" */
  previewLevel?: SoundLevel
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
const bpm = defineModel<number>('bpm', { required: true })
const shouldHearBeat = defineModel<boolean>('shouldHearBeat', {
  required: true,
})

const { t, locale } = useI18n()
const { isPreviewEnabled, isSaveRecordingsEnabled } = useSettings()
const showLiveNotes = useShowLiveNotes()
const sungNote = shallowRef<NoteInfo | null>(null)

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
/* Recorded tracks can't follow a new tempo */
const isTempoLocked = computed(
  () => isBusy.value || hasTracks.value || props.isRestoring,
)
/* A take plays the tracks that are ready as it starts, so a track still being
 * read would stay silent all through it */
const canRecord = computed(
  () =>
    !props.isRestoring && !(shouldHearTracks.value && player.isReading.value),
)
/* Fastest at the top, and no beat last */
const tempoOptions = computed(() =>
  [...ALLOWED_BPMS.toReversed(), NO_BEAT].map((value) => ({
    value,
    label: value === NO_BEAT ? t('voiceLayers.noBeat') : `${value} BPM`,
  })),
)
/* Without a tempo the toggle has nothing to switch, so it shows as off */
const isBeatOn = computed({
  get: () => bpm.value !== NO_BEAT && shouldHearBeat.value,
  set: (isOn) => (shouldHearBeat.value = isOn),
})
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
/* The big button is for all tracks: while one plays alone, it brings the others
 * in */
const isMixPlaying = computed(
  () => player.isPlaying.value && player.soloSlot.value === null,
)
/* The triangle's weight sits left of its box: 1px right looks centred.
 * Physical, not logical: the icon points right in RTL too. */
const playIconClass = computed(() =>
  isMixPlaying.value ? undefined : 'translate-x-px',
)

/* One tap, not a jump then Play: play() must run inside the tap */
function playFromStart() {
  player.seekTo(0)
  if (!isMixPlaying.value) player.play()
}

function toggleTrack(slotIndex: number) {
  if (player.soloSlot.value === slotIndex) player.pause()
  else player.playOnly(slotIndex)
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
        :icon="isMixPlaying ? 'pi pi-pause' : 'pi pi-play'"
        :iconClass="playIconClass"
        :aria-label="t(isMixPlaying ? 'generic.pause' : 'generic.play')"
        :disabled="!canPlay"
        size="small"
        severity="success"
        rounded
        data-testid="layers-play"
        :data-playing="isMixPlaying"
        @click="isMixPlaying ? player.pause() : player.play()"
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
      <PrimeSelect
        v-model="bpm"
        :options="tempoOptions"
        optionLabel="label"
        optionValue="value"
        size="small"
        :disabled="isTempoLocked"
        :ariaLabel="t('generic.tempo')"
        data-testid="layers-tempo"
      >
        <template #header>
          <div
            class="px-3 py-2 text-xs font-medium text-(--p-text-muted-color)"
          >
            {{ t('generic.tempo') }}
          </div>
        </template>
        <!-- As wide as the widest option, so a pick moves nothing -->
        <template #value="{ value }">
          <span class="grid">
            <span
              v-for="option in tempoOptions"
              :key="option.value"
              class="[grid-area:1/1]"
              :class="{ invisible: option.value !== value }"
              :aria-hidden="option.value !== value"
              >{{ option.label }}</span
            >
          </span>
        </template>
      </PrimeSelect>
      <ToggleIconButton
        v-model="isBeatOn"
        control="beat"
        labelFrom="always"
        :disabled="isBusy || bpm === NO_BEAT"
        data-testid="layers-hear-beat"
      />
      <ToggleIconButton
        v-model="shouldHearTracks"
        control="hearTracks"
        labelFrom="always"
        :disabled="isBusy"
        data-testid="layers-hear-tracks"
      />
      <ToggleIconButton
        v-model="showLiveNotes"
        control="liveNotes"
        labelFrom="always"
        data-testid="layers-live-notes"
      />
      <!-- Locked during a take: switching the mic would stall the recording -->
      <ToggleIconButton
        v-if="previewLevel"
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        labelFrom="always"
        :disabled="isBusy"
        data-testid="layers-preview"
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
    <PrimeMessage
      severity="info"
      size="small"
      icon="pi pi-headphones"
      class="self-start"
      :class="{ invisible: !shouldHearTracks && !isBeatOn }"
      data-testid="layers-headphones"
    >
      {{ t('voiceLayers.headphones') }}
    </PrimeMessage>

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
      :soloSlot="player.soloSlot.value"
      :recordingSlot="recording?.slot.value ?? null"
      :recordingState="recordingState"
      :canRecord="canRecord"
      :countIn="recording?.countIn.value ?? null"
      :bpm="bpm"
      :beat="recording?.beat.value ?? null"
      :showNotes="showLiveNotes"
      :sungNote="sungNote"
      :elapsedMs="recording?.elapsedMs.value ?? 0"
      @record="emit('record', $event)"
      @stop="recording?.stop()"
      @update="(slotIndex, changes) => emit('update', slotIndex, changes)"
      @remove="emit('remove', $event)"
      @seek="player.seekTo"
      @togglePlay="toggleTrack"
    />

    <!-- Below the tracks, so it moves nothing as it comes and goes. The note
         shows in the track being recorded, which is on screen on a phone. -->
    <LiveWaveform
      v-if="isBusy && recording?.liveStream.value"
      v-model:noteInfo="sungNote"
      :stream="recording.liveStream.value"
      :showNotes="false"
    />
    <template v-else>
      <!-- Where the waveform comes, right under the track to record next -->
      <div
        v-if="previewLevel && isPreviewEnabled"
        class="flex flex-col gap-2"
        data-testid="layers-preview-panel"
      >
        <VolumeBar :level="previewLevel" :isSinging="!!previewNote" />
        <LiveNoteReadout :noteInfo="previewNote ?? null" />
      </div>
      <p v-if="hasTracks" class="text-xs text-(--p-text-muted-color)">
        {{ t('voiceLayers.moveHint') }} {{ t('voiceLayers.tempoHint') }}
      </p>
    </template>
  </div>
</template>
