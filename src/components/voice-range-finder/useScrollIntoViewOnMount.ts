import type { ShallowRef } from 'vue'

/*
 * From xs up the action bar sits below the tall My range card, so a card that
 * replaces it (the search step, the result) can land below the fold. 'nearest'
 * leaves an already visible card alone (phones pin the bar, so it is); give
 * the element scroll-mb-4 to keep it off the window edge. Smooth unless the
 * device asks for reduced motion.
 */
export function useScrollIntoViewOnMount(
  element: Readonly<ShallowRef<HTMLElement | null>>,
) {
  onMounted(() => {
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    element.value?.scrollIntoView({
      block: 'nearest',
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
  })
}
