<script setup lang="ts">
import type { MenuItem } from 'primevue/menuitem'

import { useShowLiveNotes } from '@/components/song-analyser/liveNotesSetting'
import { formatFileSize } from '@/components/song-analyser/recorderFormat'
import type { Room } from '@/components/voice-effects/voiceEffects'
import type { BeatPreview } from '@/composables/useBeatPreview'

import { CHOIR_MAKER_TEMPO, NO_BEAT } from './beat'
import RoomPicker from './RoomPicker.vue'
import SpeedPicker from './SpeedPicker.vue'
import type { useMixDownload } from './useMixDownload'

/* What is set for all the tracks, before recording and after, and Download */
type Props = {
  /* The beat to hear before recording */
  beatPreview: BeatPreview
  mixDownload: ReturnType<typeof useMixDownload>
  hasTracks: boolean
  isTempoLocked: boolean
  /* Not every track sounds the way the singer set it yet */
  isPreparing: boolean
  isChangingSpeed: boolean
  /* Something is being recorded */
  isBusy: boolean
  /* There is a microphone for "See my voice" */
  hasVoicePreview: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  listen: []
}>()

const bpm = defineModel<number>('bpm', { required: true })
const isBeatOn = defineModel<boolean>('isBeatOn', { required: true })
const shouldHearTracks = defineModel<boolean>('shouldHearTracks', {
  required: true,
})
const speed = defineModel<number>('speed', { required: true })
const room = defineModel<Room>('room', { required: true })
const roomAmount = defineModel<number>('roomAmount', { required: true })

const { t, locale } = useI18n()
const { isPreviewEnabled } = useSettings()
const showLiveNotes = useShowLiveNotes()

/* Doesn't change identity while the page is open */
const { isMaking, canDownload, sizes, download } = props.mixDownload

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
  <div class="flex flex-wrap items-center gap-3">
    <TempoPicker
      v-model="bpm"
      :options="CHOIR_MAKER_TEMPO"
      :beatPreview="beatPreview"
      :isLocked="isTempoLocked"
      :lockedHint="hasTracks ? t('choirMaker.tempoHint') : undefined"
      :disabled="isBusy"
      @listen="emit('listen')"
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
      v-if="hasVoicePreview"
      v-model="isPreviewEnabled"
      control="seeMyVoice"
      labelFrom="always"
      :disabled="isBusy"
      data-testid="choir-maker-preview"
    />
    <SpeedPicker
      v-model="speed"
      :isChanging="isChangingSpeed"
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
        !canDownload || isPreparing || isChangingSpeed || isBusy || isMaking
      "
      aria-haspopup="menu"
      data-testid="choir-maker-download"
      @click="downloadMenu?.toggle($event)"
    />
    <PrimeMenu ref="downloadMenu" :model="downloadItems" popup />
  </div>
</template>
