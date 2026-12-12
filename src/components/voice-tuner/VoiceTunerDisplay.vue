<script setup lang="ts">
import PitchReadoutRow from '@/components/pitch-detector/PitchReadoutRow.vue'
import type { PitchLaneDetection } from '@/components/pitch-detector/pitchLanes'
import { programControls } from '@/constants/programControls'
import { useMediaQuery } from '@vueuse/core'

/*
 * What the Voice Tuner shows: the two toggles and the readouts. It never
 * touches a microphone, so the real page and the debug page can feed it from
 * different sources.
 */
type Props = {
  /* One 'low' lane alone, both lanes with two singers */
  laneDetections: PitchLaneDetection[]
  micPermission: PermissionState | null
}

const props = defineProps<Props>()

const isPreviewEnabled = defineModel<boolean>('isPreviewEnabled', {
  required: true,
})
const isDuetEnabled = defineModel<boolean>('isDuetEnabled', { required: true })

const { t } = useI18n()

/* A short screen (a phone in landscape) can't fit the full-size readout under
 * the header: even one voice ran off the bottom in Safari on an iPhone. There
 * every readout is a step smaller, and the duet sits side by side, as on the
 * pitch detector. */
const isShortViewport = useMediaQuery('(max-height: 599px)')

/* One voice has the lower part of the page to itself, so the cents bar grows
 * with the screen like the Instrument Tuner's: 30svh is ~225px on an iPhone 16
 * in portrait and ~100px in landscape. The 15rem cap matches the tuner's
 * max-h-60; the 4rem floor is the compact bar's size. svh leaves room for
 * Safari's toolbar. */
const SINGLE_VOICE_BAR_HEIGHT = 'h-[clamp(4rem,30svh,15rem)]'

const isMicDenied = computed(() => props.micPermission === 'denied')

const isReadoutVisible = computed(
  () => isPreviewEnabled.value && props.micPermission === 'granted',
)

/* A blocked mic disables both toggles, so the hint can't point at them then */
const hint = computed(() =>
  isMicDenied.value
    ? t('errors.microphoneDenied')
    : t('generic.turnOnPreview', {
        toggle: t(programControls.seeMyVoice.labelKey),
      }),
)
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center"
    :class="isShortViewport ? 'gap-2' : 'gap-8'"
    data-testid="voice-tuner"
  >
    <!-- Two equal columns, each button hugging the middle, so the gap sits on
         the screen's centre line and lines up with the duet readouts below.
         The gap is a middle track, not `gap`: grid grows it to 1rem from
         spare room before the 1fr columns take any, and it gives back down to
         0.5rem when a long label needs the width. The second button skips it
         with col-start-3. -->
    <div
      class="grid grid-cols-[1fr_minmax(0.5rem,1rem)_1fr] items-center *:first:justify-self-end *:last:col-start-3 *:last:justify-self-start"
    >
      <ToggleIconButton
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        labelFrom="xs"
        :disabled="isMicDenied"
      />
      <ToggleIconButton
        v-model="isDuetEnabled"
        control="duet"
        labelFrom="xs"
        :disabled="isMicDenied"
      />
    </div>

    <!-- The hint and the readouts share one cell, and the readouts hide with
         `invisible`, so turning "See my voice" on moves nothing -->
    <div
      class="grid w-full place-items-center"
      :class="isShortViewport ? 'max-w-2xl' : 'max-w-md'"
    >
      <PitchReadoutRow
        class="[grid-area:1/1]"
        :class="isReadoutVisible ? 'visible' : 'invisible'"
        :laneDetections="laneDetections"
        :isVisible="isReadoutVisible"
        :isStacked="!isShortViewport"
        isFramed
        :isCompact="isShortViewport"
        :singleBarHeight="SINGLE_VOICE_BAR_HEIGHT"
      />
      <p
        v-if="!isReadoutVisible"
        class="text-center text-(--p-text-muted-color) [grid-area:1/1]"
        data-testid="voice-tuner-hint"
      >
        {{ hint }}
      </p>
    </div>
  </div>
</template>
