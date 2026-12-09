<script setup lang="ts">
type Props = {
  score: number
  totalTargets: number
  elapsedSeconds: number
}

defineProps<Props>()

const emit = defineEmits<{
  stop: []
}>()

const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col items-center gap-2">
    <PrimeButton
      class="min-w-20"
      severity="danger"
      size="small"
      rounded
      @click="emit('stop')"
    >
      {{ t('generic.stop') }}
    </PrimeButton>
    <p class="text-lg font-medium text-(--p-text-color)">
      {{ t('generic.score') }}
      <span class="tabular-nums">{{ score }} / {{ totalTargets }}</span>
    </p>
    <p
      class="min-w-20 text-end text-lg text-(--p-text-muted-color) tabular-nums"
    >
      <i class="pi pi-clock me-1 text-[1em]!" aria-hidden="true" />{{
        elapsedSeconds
      }}s
    </p>
  </div>
</template>
