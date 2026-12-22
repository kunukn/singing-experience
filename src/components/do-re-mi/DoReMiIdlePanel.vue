<script setup lang="ts">
import type { Difficulty } from '@/constants/difficulty'
import type { ScaleMode } from '@/utils/noteUtils'

type Props = {
  isPlayingSequence: boolean
  micPermission: PermissionState | null
  error: string | null
}

defineProps<Props>()

const emit = defineEmits<{
  start: []
  toggleDoReMi: []
}>()

const startOffset = defineModel<number>('startOffset', { required: true })
const scaleMode = defineModel<ScaleMode>('scaleMode', { required: true })
const durationSec = defineModel<number>('durationSec', { required: true })
const difficulty = defineModel<Difficulty>('difficulty', { required: true })
const isPreviewEnabled = defineModel<boolean>('isPreviewEnabled', {
  required: true,
})
const showDoReMiTarget = defineModel<boolean>('showDoReMiTarget', {
  required: true,
})
const isPitchSnapEnabled = defineModel<boolean>('isPitchSnapEnabled', {
  required: true,
})

const { t } = useI18n()
</script>

<template>
  <div class="flex w-full flex-col items-center gap-4 sm:mb-4">
    <DoReMiSettingsRow
      v-model:startOffset="startOffset"
      v-model:scaleMode="scaleMode"
      v-model:durationSec="durationSec"
      v-model:difficulty="difficulty"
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
        size="small"
        rounded
        @click="emit('toggleDoReMi')"
      >
        {{
          isPlayingSequence ? t('generic.muteButton') : t('doReMi.doReMiButton')
        }}
      </PrimeButton>

      <ToggleIconButton
        v-model="isPreviewEnabled"
        control="seeMyVoice"
        :disabled="micPermission === 'denied'"
      />

      <ToggleIconButton v-model="showDoReMiTarget" control="showNoteTarget" />

      <ToggleIconButton v-model="isPitchSnapEnabled" control="snap" />
    </div>

    <p v-if="error" class="text-sm text-(--app-red-text)">{{ error }}</p>
  </div>
</template>
