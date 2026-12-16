<script setup lang="ts">
/*
 * The app's slider for one value: PrimeVue's Slider, with a click that lands
 * where it is aimed. PrimeVue's click shares the drag's rounding: it moves
 * toward the current value only once a whole step is passed, so a click just
 * short of the next step does nothing, which shows on a slider with few
 * steps. Here a click on the track takes the nearest step, as a native range
 * input does; dragging and keys stay PrimeVue's. The track is only a few
 * pixels tall, so a band as tall as the handle takes clicks too: the root's
 * own ::before, so the click is still the root's and lands in its box.
 * Attributes (aria, pt, class) go on to the PrimeVue Slider. Two handles
 * stay a plain PrimeSlider with `range`.
 */
type Props = {
  min: number
  max: number
  step: number
}

defineOptions({ inheritAttrs: false })

const props = defineProps<Props>()
const value = defineModel<number>({ required: true })

const wrapper = useTemplateRef<HTMLElement>('wrapper')

function handleClickCapture(event: MouseEvent) {
  const root = wrapper.value?.firstElementChild
  if (!(root instanceof HTMLElement) || root.matches('.p-disabled')) return

  /* On the handle PrimeVue leaves the value be, and so does this */
  const handle = root.querySelector<HTMLElement>('[data-pc-section="handle"]')
  if (handle?.contains(event.target as Node)) return

  /* Capture, on the way down: PrimeVue's own click never runs */
  event.stopPropagation()

  const rect = root.getBoundingClientRect()
  const isRtl = getComputedStyle(root).direction === 'rtl'
  const offset = isRtl ? rect.right - event.clientX : event.clientX - rect.left
  const steps = Math.round(
    ((offset / rect.width) * (props.max - props.min)) / props.step,
  )
  const nearest = Math.round((props.min + steps * props.step) * 100) / 100

  value.value = Math.min(props.max, Math.max(props.min, nearest))
  /* As a native range input: the keys carry on from the click */
  handle?.focus({ preventScroll: true })
}
</script>

<template>
  <div ref="wrapper" @click.capture="handleClickCapture">
    <PrimeSlider
      v-bind="$attrs"
      v-model="value"
      :min="min"
      :max="max"
      :step="step"
      class="before:absolute before:inset-x-0 before:-inset-y-2"
    />
  </div>
</template>
