<script setup lang="ts">
/*
 * The app's slider for one value: PrimeVue's Slider, with a click and a drag
 * that land where they are aimed. PrimeVue rounds toward the current value:
 * it moves only once a whole step is passed, so a click just short of the
 * next step does nothing and a drag trails the pointer, which shows on a
 * slider with few steps. Here both take the nearest step, as a native range
 * input does; keys stay PrimeVue's. The drag is Pointer Events on the
 * handle, one path for mouse, touch and pen, captured so it follows outside
 * the track; PrimeVue's own mouse and touch drag never start, so its
 * `slideend` never fires. The track is only a few pixels tall, so a band as
 * tall as the handle takes clicks too: the root's own ::before, so the click
 * is still the root's and lands in its box. Attributes (aria, pt, class) go
 * on to the PrimeVue Slider. Two handles stay a plain PrimeSlider with
 * `range`.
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

/* The pointer dragging the handle, if any */
let dragPointerId: number | null = null

function sliderParts() {
  const root = wrapper.value?.firstElementChild
  if (!(root instanceof HTMLElement) || root.matches('.p-disabled')) return null

  const handle = root.querySelector<HTMLElement>('[data-pc-section="handle"]')
  return handle ? { root, handle } : null
}

const isOnHandle = (event: Event, handle: HTMLElement) =>
  handle.contains(event.target as Node)

/* The step nearest a point along the track, kept to the ends */
function nearestStepAt(root: HTMLElement, clientX: number) {
  const rect = root.getBoundingClientRect()
  const isRtl = getComputedStyle(root).direction === 'rtl'
  const offset = isRtl ? rect.right - clientX : clientX - rect.left
  const steps = Math.round(
    ((offset / rect.width) * (props.max - props.min)) / props.step,
  )
  /* Two places, as PrimeVue rounds: 0.05 * 13 is 0.6500000000000001 */
  const nearest = Math.round((props.min + steps * props.step) * 100) / 100

  return Math.min(props.max, Math.max(props.min, nearest))
}

function handleClickCapture(event: MouseEvent) {
  const parts = sliderParts()
  /* On the handle, the end of a drag: the drag has set the value */
  if (!parts || isOnHandle(event, parts.handle)) return

  /* Capture, on the way down: PrimeVue's own click never runs */
  event.stopPropagation()
  value.value = nearestStepAt(parts.root, event.clientX)
  /* As a native range input: the keys carry on from the click */
  parts.handle.focus({ preventScroll: true })
}

function handlePointerDown(event: PointerEvent) {
  const parts = sliderParts()
  if (!parts || !isOnHandle(event, parts.handle) || event.button !== 0) return

  /* No mousedown follows, so PrimeVue's mouse drag never starts, and no
   * text gets selected along the way */
  event.preventDefault()
  parts.handle.setPointerCapture(event.pointerId)
  parts.handle.focus({ preventScroll: true })
  dragPointerId = event.pointerId
}

function handlePointerMove(event: PointerEvent) {
  const parts = sliderParts()
  if (event.pointerId !== dragPointerId || !parts) return

  value.value = nearestStepAt(parts.root, event.clientX)
}

function handlePointerEnd(event: PointerEvent) {
  if (event.pointerId === dragPointerId) dragPointerId = null
}

/* Touch fires its own events beside the pointer's: kept from the handle, so
 * PrimeVue's touch drag never starts */
function handleTouchCapture(event: TouchEvent) {
  const parts = sliderParts()
  if (parts && isOnHandle(event, parts.handle)) event.stopPropagation()
}
</script>

<template>
  <div
    ref="wrapper"
    @click.capture="handleClickCapture"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerEnd"
    @pointercancel="handlePointerEnd"
    @lostpointercapture="handlePointerEnd"
    @touchstart.capture.passive="handleTouchCapture"
    @touchmove.capture.passive="handleTouchCapture"
    @touchend.capture="handleTouchCapture"
  >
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
