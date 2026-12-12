<script setup lang="ts">
import { toAccidentalGlyph } from '@/utils/noteUtils'
import { directionalTextColor } from '@/utils/pitchColors'

type Props = {
  note: string
  octave: number
  cents: number
  frequency: number
  isClean: boolean
}

const props = defineProps<Props>()

const { t } = useI18n()
const { isDark } = useDarkMode()
</script>

<template>
  <!-- Shared cents colours: green clean, blue flat, yellow → red sharp -->
  <div
    class="flex flex-col items-center transition-colors duration-150"
    :style="{
      color: props.isClean
        ? directionalTextColor(props.cents, isDark)
        : undefined,
    }"
    :class="{ 'text-(--p-text-muted-color) opacity-30': !props.isClean }"
  >
    <!-- Always rendered (hidden when unclean) so the Hz line keeps its y position -->
    <div :class="{ invisible: !props.isClean }" :aria-hidden="!props.isClean">
      <span class="text-5xl font-bold tracking-tight sm:text-7xl">
        {{ toAccidentalGlyph(props.note) }}
      </span>
      <span class="mt-1 inline-block align-top text-2xl font-light sm:text-4xl">
        {{ props.octave }}
      </span>
    </div>
    <span class="mt-1 text-xs text-(--p-text-muted-color) tabular-nums">
      {{ Math.round(props.frequency) }}
      {{ t('generic.hz') }}
    </span>
  </div>
</template>
