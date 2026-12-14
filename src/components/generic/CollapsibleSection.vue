<script setup lang="ts">
/*
 * A section that folds away behind a quiet chevron toggle, for optional extras
 * that would otherwise crowd a program's main controls. The content is hidden,
 * not removed, so it keeps its state (a chart's scroll position) when it folds.
 *
 * The open state is the caller's: each decides where it lives and how it
 * starts.
 */
type Props = {
  title: string
  /* On the toggle, for tests */
  toggleTestId?: string
}

defineProps<Props>()

const isOpen = defineModel<boolean>('open', { required: true })

const panelId = useId()
</script>

<template>
  <section class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-x-2">
      <h3>
        <PrimeButton
          severity="secondary"
          text
          size="small"
          :icon="isOpen ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
          :label="title"
          :aria-expanded="isOpen"
          :aria-controls="panelId"
          :data-testid="toggleTestId"
          @click="isOpen = !isOpen"
        />
      </h3>
      <!-- Beside the toggle, e.g. what the folded content holds -->
      <slot name="summary" />
    </div>
    <div v-show="isOpen" :id="panelId">
      <slot />
    </div>
  </section>
</template>
