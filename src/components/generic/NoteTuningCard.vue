<script setup lang="ts">
import type { TuningReach } from '@/composables/useNoteTuning'

/* The card shown while a setting is picked by singing it (see useNoteTuning):
 * the prompt, a hold bar and the live note, then a short confirmation. Renders
 * nothing when there is neither. */
type Props = {
  isTuning: boolean
  /* 0–1 share of the hold */
  progress: number
  /* The note being held, or null before the first one */
  noteLabel: string | null
  /* How well the held note fitted, while its confirmation is up */
  reach: TuningReach | null
  /* The confirmation for that reach */
  resultText: string | null
}

const props = defineProps<Props>()

const emit = defineEmits<{ cancel: [] }>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="props.isTuning || props.resultText"
    class="flex w-full max-w-sm flex-col items-center gap-2 rounded-lg border border-(--p-content-border-color) bg-(--p-content-background) p-3"
    data-testid="note-tuning"
    :data-tuning="props.isTuning"
  >
    <template v-if="props.isTuning">
      <p class="text-center text-sm">
        <i class="pi pi-microphone me-1 text-[1em]!" aria-hidden="true" />{{
          t('singTheKeys.tunePrompt')
        }}
      </p>
      <div class="flex w-full items-center gap-3">
        <!--
          PrimeVue's 1 s width transition is switched off inline (a Tailwind
          class loses to its unlayered style): progress already moves every
          frame, and the transition made the bar trail the real hold, never
          visibly full, and drain on reset.
        -->
        <PrimeProgressBar
          class="h-2 flex-1"
          :value="Math.round(props.progress * 100)"
          :showValue="false"
          :pt="{ value: { style: { transition: 'none' } } }"
        />
        <span
          class="min-w-10 text-end font-semibold tabular-nums"
          dir="ltr"
          data-testid="note-tuning-note"
          >{{ props.noteLabel ?? '–' }}</span
        >
      </div>
      <PrimeButton
        severity="secondary"
        size="small"
        rounded
        text
        @click="emit('cancel')"
      >
        {{ t('singTheKeys.tuneCancel') }}
      </PrimeButton>
    </template>
    <p
      v-else
      class="text-sm font-medium"
      :class="
        props.reach === 'exact'
          ? 'text-(--app-green-text)'
          : 'text-(--app-orange-text)'
      "
      data-testid="note-tuning-result"
      :data-reach="props.reach"
    >
      {{ props.resultText }}
    </p>
  </div>
</template>
