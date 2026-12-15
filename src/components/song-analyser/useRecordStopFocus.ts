import type { ShallowRef } from 'vue'

import type { RecorderStatus } from './useVoiceRecorder'

/* PrimeButton instances: their root element is the <button> */
type ButtonInstance = { $el: HTMLElement } | null

/*
 * Record and Stop take each other's place, and the focused one leaving would
 * drop focus to the page. Focus follows instead, so a keyboard singer can
 * press the same key to start and stop.
 *
 * Record to Stop: only when Record had focus as it was pressed, as it does
 * from the keyboard. Mouse presses in Safari don't focus a button, so there
 * focus stays put.
 *
 * Stop to Record: whenever Stop has focus as recording ends, pressed or not.
 * A take that hits the time limit ends with focus on Stop too. Keep old take
 * leaves with recording as well, so it hands focus to Record the same way.
 */
export function useRecordStopFocus(
  status: () => RecorderStatus,
  recordButton: Readonly<ShallowRef<ButtonInstance>>,
  stopButton: Readonly<ShallowRef<ButtonInstance>>,
  keepOldTakeButton?: Readonly<ShallowRef<ButtonInstance>>,
) {
  let shouldFocusStop = false
  let shouldFocusRecord = false

  /* Call as Record is pressed, before the status changes */
  function noteRecordPress() {
    shouldFocusStop = document.activeElement === recordButton.value?.$el
  }

  /* 'pre': Stop is still on screen, so whether it has focus can be read */
  watch(
    status,
    (current, previous) => {
      if (previous === 'recording' && current !== 'recording') {
        const focused = document.activeElement
        shouldFocusRecord =
          focused !== null &&
          (focused === stopButton.value?.$el ||
            focused === keepOldTakeButton?.value?.$el)
      }
    },
    { flush: 'pre' },
  )

  /* 'post': the button taking focus is on screen. A start that fails (mic
   * refused) goes back to idle and forgets the request. */
  watch(
    status,
    (current) => {
      if (current === 'recording' && shouldFocusStop) {
        stopButton.value?.$el.focus()
      }
      if (current === 'idle' && shouldFocusRecord) {
        recordButton.value?.$el.focus()
      }
      if (current !== 'starting') shouldFocusStop = false
      shouldFocusRecord = false
    },
    { flush: 'post' },
  )

  return { noteRecordPress }
}
