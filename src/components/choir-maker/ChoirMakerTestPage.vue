<script setup lang="ts">
import {
  createSyntheticTake,
  type SyntheticPresetName,
} from '@/components/song-analyser/syntheticTake'
import { encodeWav } from '@/components/song-analyser/wavEncoder'
import { SPEED_AS_SUNG } from '@/components/voice-effects/voiceEffects'

import { BEATS_PER_BAR } from './beat'
import { DEFAULT_MIX_ROOM } from './mixRoom'
import { DEFAULT_TRACK_SETTINGS, type Track, MAX_TRACKS } from './tracks'
import { useTracksPlayer } from './useTracksPlayer'
import ChoirMakerDisplay from './ChoirMakerDisplay.vue'

/* What Record puts in each slot, in place of a voice */
const PRESETS: SyntheticPresetName[] = [
  'steadyScale',
  'vibrato',
  'tooShort',
  'staccato',
  'portamento',
  'speechLike',
]
/* Short enough to see a drag on a ten-second timeline */
const TAKE_SECONDS = 6

const tracks = shallowRef<readonly (Track | null)[]>(
  Array.from({ length: MAX_TRACKS }, () => null),
)
const shouldHearTracks = ref(true)
const bpm = ref(90)
const shouldHearBeat = ref(false)
const isChartOpen = ref(false)
const room = ref(DEFAULT_MIX_ROOM.room)
const roomAmount = ref(DEFAULT_MIX_ROOM.roomAmount)
const speed = ref(SPEED_AS_SUNG)
const player = useTracksPlayer(
  () => tracks.value,
  () => ({ room: room.value, roomAmount: roomAmount.value }),
  () => speed.value,
)
const beatPreview = useBeatPreview(() => bpm.value, BEATS_PER_BAR)

function createTrack(slotIndex: number): Track {
  const { samples, sampleRate } = createSyntheticTake(PRESETS[slotIndex])
  const blob = encodeWav(
    samples.subarray(0, TAKE_SECONDS * sampleRate),
    sampleRate,
  )

  return {
    ...DEFAULT_TRACK_SETTINGS,
    take: {
      blob,
      mimeType: blob.type,
      recordedAt: new Date(),
      stopReason: 'user',
      hasAutoGain: false,
      source: 'recorded',
    },
  }
}

function setTrack(slotIndex: number, track: Track | null) {
  tracks.value = tracks.value.with(slotIndex, track)
}

setTrack(0, createTrack(0))
setTrack(1, createTrack(1))
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="choir-maker-test-page">
    <ProgramHeader programKey="choirMaker" titleSuffix="(Test)" />
    <p class="text-center text-sm text-(--p-text-muted-color)">
      Record adds a made-up take. No microphone.
    </p>
    <ChoirMakerDisplay
      v-model:shouldHearTracks="shouldHearTracks"
      v-model:bpm="bpm"
      v-model:shouldHearBeat="shouldHearBeat"
      v-model:isChartOpen="isChartOpen"
      v-model:room="room"
      v-model:roomAmount="roomAmount"
      v-model:speed="speed"
      :tracks="tracks"
      :player="player"
      :beatPreview="beatPreview"
      @record="(slotIndex) => setTrack(slotIndex, createTrack(slotIndex))"
      @update="
        (slotIndex, changes) =>
          setTrack(slotIndex, { ...tracks[slotIndex]!, ...changes })
      "
      @copy="(from, to) => setTrack(to, tracks[from])"
      @remove="(slotIndex) => setTrack(slotIndex, null)"
    />
  </div>
</template>
