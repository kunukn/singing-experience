<script setup lang="ts">
import type { ToneDetectionResult } from '@/components/tone-detector/toneDetectionTypes'
import DetectedToneCard from './DetectedToneCard.vue'
import { chordNameOf } from './toneChord'

type Props = {
  detection: ToneDetectionResult
  description: string
  /* Name the chord the tones spell — for instruments, where a chord is the
   * point. A duet's two notes never make a chord (it takes three). */
  showChord?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()

const { detectedTones, isListening, error, start, stop } = props.detection

const chordName = computed(() =>
  props.showChord
    ? chordNameOf(detectedTones.value.map((tone) => tone.midiNote))
    : null,
)

function toggle() {
  if (isListening.value) stop()
  else start()
}

onUnmounted(() => {
  stop()
})
</script>

<template>
  <div
    class="flex flex-1 flex-col items-center gap-4 sm:gap-6"
    data-testid="tone-detector-display"
  >
    <p class="text-sm text-(--p-text-muted-color)">
      <span>{{ description }}</span>
    </p>

    <p v-if="error" class="text-sm text-(--p-red-400)">{{ error }}</p>

    <slot />

    <div class="flex w-full items-center justify-center">
      <PrimeButton
        class="min-w-20"
        :severity="isListening ? 'danger' : 'success'"
        size="small"
        rounded
        @click="toggle"
      >
        {{ isListening ? t('generic.stop') : t('generic.start') }}
      </PrimeButton>
    </div>

    <div v-if="isListening" class="flex w-full flex-col items-center gap-4">
      <!-- min-height reserves stable space to prevent layout shift -->
      <div class="flex min-h-20 w-full items-center justify-center sm:min-h-24">
        <p
          v-if="detectedTones.length === 0"
          class="text-sm text-(--p-text-muted-color)"
        >
          {{ t('generic.listening') }}
        </p>

        <div
          v-else
          class="flex flex-wrap items-baseline justify-center gap-4 sm:gap-6"
        >
          <DetectedToneCard
            v-for="tone in detectedTones"
            :key="tone.midiNote"
            :note="tone.note"
            :octave="tone.octave"
            :cents="tone.cents"
            :frequency="tone.frequency"
            :isClean="tone.isClean"
          />
        </div>
      </div>

      <!-- Reserved even when empty, so a chord coming and going doesn't push
           the count line up and down -->
      <p
        v-if="showChord"
        class="min-h-7 text-lg font-semibold"
        data-testid="tone-detector-chord"
      >
        <template v-if="chordName">
          {{ t('toneDetector.chordName', { name: chordName }) }}
        </template>
      </p>

      <p class="text-xs text-(--p-surface-500) tabular-nums">
        {{
          t(
            'toneDetector.tonesDetected',
            { count: detectedTones.length },
            detectedTones.length,
          )
        }}
      </p>
    </div>

    <p v-else class="text-sm text-(--p-text-muted-color)">
      {{ t('toneDetector.pressStart') }}
    </p>
  </div>
</template>
