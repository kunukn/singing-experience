/* A finger never lands perfectly still. On a phone's timeline a pixel can be
 * over 100 ms, so a tap must not move the track. */
const DRAG_THRESHOLD_PX = 3

type LaneDragOptions = {
  /* The element whose width is the whole timeline */
  lane: () => HTMLElement | null
  /* The finger is down on this element, and may be about to drag it */
  onPress?: (target: HTMLElement) => void
  /* The distance from where the drag began, as a share of the lane, positive
   * towards later */
  onDrag: (share: number) => void
  /* Let go: keep it */
  onDrop: () => void
  /* The browser took the gesture over, to scroll the page: put it back */
  onCancel: () => void
}

/*
 * Drags something along a lane. Pointer Events, since no native control moves a
 * block along a track. The dragged element needs `touch-action: pan-y`, so
 * swiping up or down over it still scrolls the page. The pointer is captured,
 * which also keeps the tap iOS sends after a drag on the dragged element:
 * docs/research/ios-drag-ends-in-tap-2026-12-16.md
 */
export function useLaneDrag({
  lane,
  onPress,
  onDrag,
  onDrop,
  onCancel,
}: LaneDragOptions) {
  let pointerId: number | null = null
  let startX = 0
  let hasMoved = false

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0 || pointerId !== null) return

    const target = event.currentTarget as HTMLElement
    target.setPointerCapture(event.pointerId)
    pointerId = event.pointerId
    startX = event.clientX
    hasMoved = false
    onPress?.(target)
  }

  function handlePointerMove(event: PointerEvent) {
    const rect = lane()?.getBoundingClientRect()
    if (event.pointerId !== pointerId || !rect?.width) return

    if (!hasMoved) {
      if (Math.abs(event.clientX - startX) < DRAG_THRESHOLD_PX) return

      /* Counted from here, so passing the threshold doesn't make it jump */
      hasMoved = true
      startX = event.clientX
    }

    const isRtl = getComputedStyle(lane()!).direction === 'rtl'
    const distance = event.clientX - startX
    onDrag((isRtl ? -distance : distance) / rect.width)
  }

  function handlePointerUp(event: PointerEvent) {
    if (event.pointerId !== pointerId) return

    pointerId = null
    if (hasMoved) onDrop()
  }

  function handlePointerCancel(event: PointerEvent) {
    if (event.pointerId !== pointerId) return

    pointerId = null
    if (hasMoved) onCancel()
  }

  return {
    pointerdown: handlePointerDown,
    pointermove: handlePointerMove,
    pointerup: handlePointerUp,
    pointercancel: handlePointerCancel,
  }
}
