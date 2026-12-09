<script setup lang="ts">
import { programControls } from '@/constants/programControls'
import type { ToggleLabelFrom } from './toggleIconButton'

type Props = {
  disabled?: boolean
  /* When "See my voice" shows as text; each page decides (see ToggleIconButton) */
  labelFrom?: ToggleLabelFrom
}

defineProps<Props>()
const modelValue = defineModel<boolean>({ required: true })
const { t } = useI18n()
</script>

<template>
  <ToggleIconButton
    v-model="modelValue"
    :iconOn="programControls.seeMyVoice.icon"
    :iconOff="programControls.seeMyVoice.icon"
    :label="t(programControls.seeMyVoice.labelKey)"
    :disabled="disabled"
    :labelFrom="labelFrom"
  />
</template>
