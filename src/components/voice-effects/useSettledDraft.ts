import { watchDebounced } from '@vueuse/core'

/* Waits for a slider to rest, so a drag renders once, not at every step.
 * Also covers arrow keys, which fire no drag-end event. */
export const SLIDER_SETTLE_MS = 300

/* The slider moves the draft at once; the model follows when it rests. */
export function useSettledDraft(model: Ref<number>) {
  const draft = ref(model.value)
  watch(model, (value) => {
    draft.value = value
  })
  watchDebounced(
    draft,
    (value) => {
      model.value = value
    },
    { debounce: SLIDER_SETTLE_MS },
  )

  return draft
}
