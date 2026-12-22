<script setup lang="ts">
import {
  SLIDE_WIDTH_PX,
  UNCLEAR_OPACITY,
  UNCLEAR_WIDTH_PX,
} from './choirChartLines'

/* What the chart's lines and gaps mean, on tap: a hover tooltip never shows on
 * a phone */
const { t } = useI18n()

const popover = ref<{ toggle: (event: Event) => void }>()

const SAMPLE_WIDTH = 32
const SAMPLE_HEIGHT = 20

const rows = [
  {
    key: 'slide',
    line: { y1: 16, y2: 4, strokeWidth: SLIDE_WIDTH_PX, opacity: 1 },
  },
  {
    key: 'unclear',
    line: {
      y1: SAMPLE_HEIGHT / 2,
      y2: SAMPLE_HEIGHT / 2,
      strokeWidth: UNCLEAR_WIDTH_PX,
      opacity: UNCLEAR_OPACITY,
    },
  },
  { key: 'gap', line: null },
]
</script>

<template>
  <div>
    <PrimeButton
      severity="secondary"
      text
      rounded
      size="small"
      icon="pi pi-info-circle"
      :label="t('choirMaker.chart.legend.title')"
      data-testid="choir-chart-legend-button"
      @click="popover?.toggle($event)"
    />

    <PrimePopover
      ref="popover"
      class="choir-chart-legend-popover"
      :aria-label="t('choirMaker.chart.legend.title')"
    >
      <dl
        class="flex w-64 max-w-full flex-col gap-3 text-sm"
        data-testid="choir-chart-legend"
      >
        <div v-for="{ key, line } in rows" :key="key" class="flex gap-3">
          <svg
            :width="SAMPLE_WIDTH"
            :height="SAMPLE_HEIGHT"
            class="text-primary shrink-0 rounded-xs bg-(--p-surface-100) rtl:-scale-x-100 dark:bg-(--p-surface-800)"
            aria-hidden="true"
          >
            <line
              v-if="line"
              x1="4"
              :x2="SAMPLE_WIDTH - 4"
              :y1="line.y1"
              :y2="line.y2"
              stroke="currentColor"
              :stroke-width="line.strokeWidth"
              :opacity="line.opacity"
            />
          </svg>
          <div>
            <dt class="font-medium">
              {{ t(`choirMaker.chart.legend.${key}.name`) }}
            </dt>
            <dd class="text-(--p-text-muted-color)">
              {{ t(`choirMaker.chart.legend.${key}.meaning`) }}
            </dd>
          </div>
        </div>
      </dl>
    </PrimePopover>
  </div>
</template>

<style scoped>
/*
 * A gutter on a phone, where PrimeVue pins a popover that doesn't fit beside
 * its button flush to the edge. Phone-only: on wide screens the margin would
 * push it away from its arrow.
 */
@media (max-width: 40rem) {
  :global(.choir-chart-legend-popover) {
    margin-inline: 1rem;
    max-width: calc(100vw - 2rem);
  }
}
</style>
