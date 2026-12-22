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
import type { Room } from '@/components/voice-effects/voiceEffects'
import type { BeatPreview } from '@/composables/useBeatPreview'
import type { NoteInfo } from '@/utils/noteUtils'

import { CHOIR_MAKER_TEMPO, NO_BEAT } from './beat'
import ChoirChartSection from './ChoirChartSection.vue'
import RoomPicker from './RoomPicker.vue'
import SpeedPicker from './SpeedPicker.vue'
import type { TrackRecordingState } from './TrackRow.vue'
import { type Track, type TrackSettings, MAX_TRACKS } from './tracks'
import TrackList from './TrackList.vue'
import type { useTrackRecording } from './useTrackRecording'
import type { TracksPlayer } from './useTracksPlayer'
import { useMixDownload } from './useMixDownload'

type Props = {
  tracks: readonly (Track | null)[]
  /* Saved tracks are still coming in */
  isRestoring?: boolean
  player: TracksPlayer
  /* The beat to hear before recording */
  beatPreview: BeatPreview
  /* Left out on the test page, which never touches the microphone */
  recording?: ReturnType<typeof useTrackRecording>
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
  update: [slotIndex: number, changes: Partial<TrackSettings>]
  copy: [from: number, to: number]
  remove: [slotIndex: number]
}>()

const shouldHearTracks = defineModel<boolean>('shouldHearTracks', {
  required: true,
})
const bpm = defineModel<number>('bpm', { required: true })
const shouldHearBeat = defineModel<boolean>('shouldHearBeat', {
  required: true,
})
const isChartOpen = defineModel<boolean>('isChartOpen', { required: true })
const room = defineModel<Room>('room', { required: true })
const roomAmount = defineModel<number>('roomAmount', { required: true })
const speed = defineModel<number>('speed', { required: true })

const { t, locale } = useI18n()
const { isPreviewEnabled, isSaveRecordingsEnabled } = useSettings()
const showLiveNotes = useShowLiveNotes()
const sungNote = shallowRef<NoteInfo | null>(null)

/* None changes identity while the page is open */
const { player, recording, beatPreview } = props

const {
  isMaking,
  hasFailed: hasDownloadFailed,
  canDownload,
  sizes,
  download,
} = useMixDownload(
  () => player.played.value.tracks,
  () => ({ room: room.value, roomAmount: roomAmount.value }),
)

const recordingState = computed<TrackRecordingState>(() => {
  if (!recording || recording.slot.value === null) return 'idle'
  if (recording.status.value === 'recording') return 'recording'

  return recording.countIn.value === null ? 'opening' : 'countIn'
})
const isBusy = computed(() => recordingState.value !== 'idle')
/* The last take's note must not flash up in the next count-in */
watch(isBusy, () => (sungNote.value = null))
const playheadMs = computed(() =>
  isBusy.value ? recording!.positionMs.value : player.positionMs.value,
)
const hasTracks = computed(() => props.tracks.some((track) => track !== null))
/* Recorded tracks can't follow a new tempo */
const isTempoLocked = computed(() => hasTracks.value || props.isRestoring)
/* Not every track sounds the way the singer set it yet */
const isPreparing = computed(
  () => player.isReading.value || player.changingSlots.value.includes(true),
)
/* A take plays the tracks as they are when it starts, so one still being read
 * would stay silent all through it, and one changing key stay in the old one */
const canRecord = computed(
  () => !props.isRestoring && !(shouldHearTracks.value && isPreparing.value),
)
/* Without a tempo the toggle has nothing to switch, so it shows as off */
const isBeatOn = computed({
  get: () => bpm.value !== NO_BEAT && shouldHearBeat.value,
  set: (isOn) => (shouldHearBeat.value = isOn),
})
/* Only a sound that plays during a take can leak into the mic. The count-in is
 * over before the take starts. */
const needsHeadphones = computed(
  () => isBeatOn.value || (shouldHearTracks.value && hasTracks.value),
)
const canPlay = computed(
  () => player.endMs.value > 0 && !player.isReading.value && !isBusy.value,
)

const hint = computed(() =>
  [
    t('choirMaker.hint', {
      count: new Intl.NumberFormat(locale.value).format(MAX_TRACKS),
      seconds: new Intl.NumberFormat(locale.value).format(
        MAX_RECORDING_MS / 1000,
      ),
    }),
    t(
      isSaveRecordingsEnabled.value
        ? 'choirMaker.saved'
        : 'choirMaker.memoryOnly',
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

function toggleMix() {
  if (isMixPlaying.value) player.pause()
  else player.play()
}

/* One tap, not a jump then Play: play() must run inside the tap */
function playFromStart() {
  player.seekTo(0)
  if (!isMixPlaying.value) player.play()
}

/* The beat is heard alone: the tracks start on beat 1, not wherever it is */
function listenToBeat() {
  if (player.isPlaying.value) player.pause()
  beatPreview.start()
}
watch(player.isPlaying, (isPlaying) => {
  if (isPlaying) beatPreview.stop()
})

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
    data-testid="choir-maker-display"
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
        data-testid="choir-maker-play"
        :data-playing="isMixPlaying"
        @click="toggleMix"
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
        data-testid="choir-maker-play-from-start"
        @click="playFromStart"
      />
      <span
        class="text-sm whitespace-nowrap text-(--p-text-muted-color) tabular-nums"
        data-testid="choir-maker-time"
        >{{ timeLabel }}</span
      >
      <TempoPicker
        v-model="bpm"
        :options="CHOIR_MAKER_TEMPO"
        :beatPreview="beatPreview"
        :isLocked="isTempoLocked"
        :lockedHint="hasTracks ? t('choirMaker.tempoHint') : undefined"
        :disabled="isBusy"
        @listen="listenToBeat"
      />
      <ToggleIconButton
        v-model="isBeatOn"
        control="beat"
        labelFrom="always"
        :disabled="isBusy || bpm === NO_BEAT"
        data-testid="choir-maker-hear-beat"
      />
      <ToggleIconButton
        v-model="shouldHearTracks"
        control="hearTracks"
        labelFrom="always"
        :disabled="isBusy"
        data-testid="choir-maker-hear-tracks"
      />
      <ToggleIconButton
        v-model="showLiveNotes"
        control="liveNotes"
        labelFrom="always"
        data-testid="choir-maker-live-notes"
      />
      <!-- Locked during a take: switching the mic would stall the recording -->
      <ToggleIconButton
        v-if="previewLevel"
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        labelFrom="always"
        :disabled="isBusy"
        data-testid="choir-maker-preview"
      />
      <SpeedPicker
        v-model="speed"
        :isChanging="player.isChangingSpeed.value"
        :disabled="isBusy"
      />
      <!-- Beside Download, which it is part of. Not heard during a take. -->
      <RoomPicker
        v-model:room="room"
        v-model:roomAmount="roomAmount"
        :disabled="isBusy"
      />
      <PrimeButton
        :label="t('songAnalyser.download')"
        icon="pi pi-download"
        size="small"
        severity="secondary"
        rounded
        :loading="isMaking"
        :disabled="
          !canDownload ||
          isPreparing ||
          player.isChangingSpeed.value ||
          isBusy ||
          isMaking
        "
        aria-haspopup="menu"
        data-testid="choir-maker-download"
        @click="downloadMenu?.toggle($event)"
      />
      <PrimeMenu ref="downloadMenu" :model="downloadItems" popup />
    </div>

    <!-- Kept in place when hidden, so the tracks stay put as it comes and goes -->
    <PrimeMessage
      severity="info"
      size="small"
      icon="pi pi-headphones"
      class="self-start"
      :class="{ invisible: !needsHeadphones }"
      :data-visible="needsHeadphones"
      data-testid="choir-maker-headphones"
    >
      {{ t('choirMaker.headphones') }}
    </PrimeMessage>

    <p
      v-if="recording?.errorKey.value"
      role="alert"
      class="text-sm text-(--app-red-text)"
      data-testid="choir-maker-error"
    >
      {{ t(recording.errorKey.value) }}
    </p>
    <p
      v-if="stopMessageKey"
      class="text-sm text-(--p-text-muted-color)"
      data-testid="choir-maker-stop-message"
    >
      {{ t(stopMessageKey) }}
    </p>
    <p
      v-if="player.hasSpeedFailed.value"
      role="alert"
      class="text-sm text-(--app-red-text)"
      data-testid="choir-maker-speed-error"
    >
      {{ t('choirMaker.speedFailed') }}
    </p>
    <p
      v-if="hasDownloadFailed"
      role="alert"
      class="text-sm text-(--app-red-text)"
      data-testid="choir-maker-download-error"
    >
      {{ t('choirMaker.downloadFailed') }}
    </p>

    <TrackList
      :tracks="tracks"
      :sounds="player.sounds.value"
      :failures="player.failures.value"
      :changingSlots="player.changingSlots.value"
      :endMs="player.endMs.value"
      :playheadMs="playheadMs"
      :soloSlot="player.soloSlot.value"
      :recordingSlot="recording?.slot.value ?? null"
      :recordingState="recordingState"
      :canRecord="canRecord"
      :canCopy="!isRestoring"
      :countIn="recording?.countIn.value ?? null"
      :bpm="bpm"
      :beat="recording?.beat.value ?? null"
      :showNotes="showLiveNotes"
      :sungNote="sungNote"
      :elapsedMs="recording?.elapsedMs.value ?? 0"
      @record="emit('record', $event)"
      @stop="recording?.stop()"
      @update="(slotIndex, changes) => emit('update', slotIndex, changes)"
      @copy="(from, to) => emit('copy', from, to)"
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
        data-testid="choir-maker-preview-panel"
      >
        <VolumeBar :level="previewLevel" :isSinging="!!previewNote" />
        <LiveNoteReadout :noteInfo="previewNote ?? null" />
      </div>
      <p v-if="hasTracks" class="text-xs text-(--p-text-muted-color)">
        {{ t('choirMaker.moveHint') }}
      </p>
    </template>

    <ChoirChartSection
      v-if="hasTracks"
      v-model:open="isChartOpen"
      :tracks="tracks"
      :sounds="player.sounds.value"
      :endMs="player.endMs.value"
      :playheadMs="playheadMs"
      :soloSlot="player.soloSlot.value"
      :bpm="bpm"
      :isPlaying="isMixPlaying"
      :canPlay="canPlay"
      :isLocked="isBusy"
      @seek="player.seekTo"
      @togglePlay="toggleMix"
    />
  </div>
</template>
