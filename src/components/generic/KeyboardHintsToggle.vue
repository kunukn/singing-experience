<script setup lang="ts">
import { programControls } from '@/constants/programControls'

defineProps<{ disabled?: boolean }>()
const modelValue = defineModel<boolean>({ required: true })
const { t } = useI18n()
</script>

<template>
  <ToggleIconButton
    v-model="modelValue"
    :iconOn="programControls.keyHints.icon"
    :iconOff="programControls.keyHints.iconOff"
    :label="t(programControls.keyHints.labelKey)"
    :disabled="disabled"
  />
</template>
