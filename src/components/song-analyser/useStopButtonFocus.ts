import type { ShallowRef } from 'vue'

import type { RecorderStatus } from './useVoiceRecorder'

/* PrimeButton instances: their root element is the <button> */
type ButtonInstance = { $el: HTMLElement } | null

/*
 * Record makes way for Stop as recording starts, and focus would fall back to
 * the page. When Record had focus as it was pressed, as it does from the
 * keyboard, Stop takes the focus, so the next key press stops. Mouse presses
 * in Safari don't focus a button, so there focus stays put.
 */
export function useStopButtonFocus(
  status: () => RecorderStatus,
  recordButton: Readonly<ShallowRef<ButtonInstance>>,
  stopButton: Readonly<ShallowRef<ButtonInstance>>,
) {
  let shouldFocusStop = false

  /* Call as Record is pressed, before the status changes */
  function noteRecordPress() {
    shouldFocusStop = document.activeElement === recordButton.value?.$el
  }

  /* 'post', so Stop is on screen to take the focus. A start that fails (mic
   * refused) goes back to idle and forgets the request. */
  watch(
    status,
    (current) => {
      if (current === 'recording' && shouldFocusStop) {
        stopButton.value?.$el.focus()
      }
      if (current !== 'starting') shouldFocusStop = false
    },
    { flush: 'post' },
  )

  return { noteRecordPress }
}
