<script setup lang="ts">
import type { ToneMode } from '@/composables/toneEngine'
import type { Difficulty } from '@/constants/difficulty'

type Props = {
  rangeLabel: string
  micPermission: PermissionState | null
  error: string | null
  isPlayingSequence: boolean
}

defineProps<Props>()

const emit = defineEmits<{
  start: []
  toggleSequence: []
}>()

const rangeIndex = defineModel<number>('rangeIndex', { required: true })
const toneMode = defineModel<ToneMode>('toneMode', { required: true })
const isPreviewEnabled = defineModel<boolean>('isPreviewEnabled', {
  required: true,
})
const holdDurationSec = defineModel<number>('holdDurationSec', {
  required: true,
})
const gameDurationSec = defineModel<number>('gameDurationSec', {
  required: true,
})
const difficulty = defineModel<Difficulty>('difficulty', { required: true })

const { t } = useI18n()
</script>

<template>
  <div class="flex w-full flex-col items-center gap-4">
    <NoteRushSettingsRow
      v-model:difficulty="difficulty"
      v-model:holdDurationSec="holdDurationSec"
      v-model:gameDurationSec="gameDurationSec"
      v-model:rangeIndex="rangeIndex"
      v-model:toneMode="toneMode"
      :rangeLabel="rangeLabel"
    />

    <div class="flex w-full flex-wrap items-center justify-center gap-2">
      <PrimeButton
        class="min-w-20"
        severity="success"
        size="small"
        rounded
        @click="emit('start')"
      >
        {{ t('generic.start') }}
      </PrimeButton>

      <PrimeButton
        class="min-w-20"
        :severity="isPlayingSequence ? 'warn' : 'secondary'"
        :aria-label="isPlayingSequence ? undefined : t('generic.listen')"
        size="small"
        rounded
        @click="emit('toggleSequence')"
      >
        <template v-if="isPlayingSequence">
          {{ t('generic.muteButton') }}
        </template>
        <NoteIcon v-else class="size-5" />
      </PrimeButton>

      <ToggleIconButton
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        :disabled="micPermission === 'denied'"
      />
    </div>

    <p v-if="error" class="text-sm text-(--app-red-text)">{{ error }}</p>
  </div>
</template>
