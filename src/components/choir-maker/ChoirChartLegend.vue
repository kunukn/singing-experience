<script setup lang="ts">
import {
  BLOCK_OPACITY,
  CURVE_WIDTH_PX,
  UNCLEAR_DASH,
  UNCLEAR_OPACITY,
  UNCLEAR_WIDTH_PX,
} from './choirChartLines'

/* What the chart's lines, blocks and gaps mean, on tap: a hover tooltip never shows on
 * a phone */
const { t } = useI18n()

const popover = ref<{ toggle: (event: Event) => void }>()

const SAMPLE_WIDTH = 32
const SAMPLE_HEIGHT = 20

const ROW_KEYS = ['curve', 'block', 'unclear', 'gap']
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
        <div v-for="key in ROW_KEYS" :key="key" class="flex gap-3">
          <svg
            :width="SAMPLE_WIDTH"
            :height="SAMPLE_HEIGHT"
            class="text-primary shrink-0 rounded-xs bg-(--p-surface-100) rtl:-scale-x-100 dark:bg-(--p-surface-800)"
            aria-hidden="true"
          >
            <path
              v-if="key === 'curve'"
              d="M4 14C10 14 10 6 16 6S22 10 28 8"
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              :stroke-width="CURVE_WIDTH_PX"
            />
            <rect
              v-else-if="key === 'block'"
              x="4"
              y="5"
              :width="SAMPLE_WIDTH - 8"
              :height="SAMPLE_HEIGHT - 10"
              rx="2"
              fill="currentColor"
              :opacity="BLOCK_OPACITY"
            />
            <line
              v-else-if="key === 'unclear'"
              x1="4"
              :x2="SAMPLE_WIDTH - 4"
              :y1="SAMPLE_HEIGHT / 2"
              :y2="SAMPLE_HEIGHT / 2"
              stroke="currentColor"
              :stroke-width="UNCLEAR_WIDTH_PX"
              :stroke-dasharray="UNCLEAR_DASH"
              :opacity="UNCLEAR_OPACITY"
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
