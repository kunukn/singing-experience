<script setup lang="ts">
import { useBreakpoints, breakpointsTailwind } from '@vueuse/core'
import { BREAKPOINT_XS_PX } from '@/constants/breakpoints'
import { LARGE_SMALL_BUTTON_ICON_PT } from '@/constants/buttonStyles'
import {
  programControls,
  type ProgramControl,
  type ProgramControlKey,
} from '@/constants/programControls'
import type { ToggleLabelBreakpoint, ToggleLabelFrom } from './toggleIconButton'

type Props = {
  /* Which toggle this is: its icon and label come from programControls */
  control: ProgramControlKey
  disabled?: boolean
  /* When the text label shows beside the icon. How much room a row has
   * depends on the page, so each toggle picks: from a Tailwind breakpoint up,
   * 'always', or 'never' (a circle at every width, for a row that has already
   * spent its space). Without text the label still reaches screen readers and
   * the tooltip through aria-label/title. Falls back to the control's own
   * setting, then md. */
  labelFrom?: ToggleLabelFrom
}

const props = defineProps<Props>()

const modelValue = defineModel<boolean>({ required: true })

const { t } = useI18n()

const definition = computed<ProgramControl>(
  () => programControls[props.control],
)
const label = computed(() => t(definition.value.labelKey))
const labelFrom = computed(
  () => props.labelFrom ?? definition.value.labelFrom ?? 'md',
)

/* Without a label PrimeVue renders the button icon-only — a native circle
 * (rounded + p-button-icon-only), no CSS overrides needed. The media queries
 * are made once here: creating them inside the computed would add listeners
 * on every re-run. */
const breakpoints = useBreakpoints({
  ...breakpointsTailwind,
  xs: BREAKPOINT_XS_PX,
})
const isAtLeast: Record<ToggleLabelBreakpoint, Ref<boolean>> = {
  xs: breakpoints.greaterOrEqual('xs'),
  sm: breakpoints.greaterOrEqual('sm'),
  md: breakpoints.greaterOrEqual('md'),
  lg: breakpoints.greaterOrEqual('lg'),
}
const isLabelVisible = computed(() => {
  if (labelFrom.value === 'always') return true
  if (labelFrom.value === 'never') return false

  return isAtLeast[labelFrom.value].value
})
</script>

<template>
  <PrimeButton
    :class="[
      // PrimeVue leaves .p-button wrappable; a short label must overflow a tight track, not break onto two lines
      'whitespace-nowrap',
      /* Off keeps the secondary button's muted colour; on brightens to full
       * text colour. Not opacity: PrimeVue already fades a disabled button,
       * and the two stacked left a disabled-off icon near invisible. */
      { 'border border-(--p-green-500)! text-(--p-text-color)!': modelValue },
    ]"
    :pt="LARGE_SMALL_BUTTON_ICON_PT"
    severity="secondary"
    text
    rounded
    size="small"
    :icon="definition.icon"
    :label="isLabelVisible ? label : undefined"
    :aria-pressed="modelValue"
    :aria-label="label"
    :title="label"
    :disabled="disabled"
    @click="modelValue = !modelValue"
  />
</template>
