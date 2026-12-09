<script setup lang="ts">
type Props = {
  elapsedSeconds: number
}

defineProps<Props>()

const emit = defineEmits<{
  stop: []
}>()

const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col items-center gap-2 sm:mb-4">
    <PrimeButton
      class="min-w-20"
      severity="danger"
      size="small"
      rounded
      @click="emit('stop')"
    >
      {{ t('generic.stop') }}
    </PrimeButton>
    <p
      class="min-w-20 text-end font-mono text-lg text-(--p-text-muted-color) tabular-nums"
      data-testid="do-re-mi-clock"
    >
      <i class="pi pi-clock me-1 text-[1em]!" aria-hidden="true" />{{
        elapsedSeconds
      }}s
    </p>
  </div>
</template>
