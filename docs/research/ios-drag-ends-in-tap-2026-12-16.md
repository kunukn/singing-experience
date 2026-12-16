# A Touch Drag on iOS Ends in a Tap

## Executive Summary

On iOS, a touch drag that scrolls nothing can end with a synthetic `mousedown` and `click`. They come after `touchend`, at the point where the drag **began**, not where it ended. A control that handles taps sees a tap where the finger first landed.

If the drag moved something away from that point, the tap now lands on whatever is there. On the Voice Effects trim bar, it hit the bar instead of the handle. PrimeVue's Slider took it for a tap on the bar and moved the dragged handle back to where it started: "I drag a bit, let go, and it goes back".

There are two fixes. Cancel the `touchend` of the drag, or capture the pointer so the click goes to the dragged element.

Found and fixed on 2026-12-16, on the trim bar's `<PrimeSlider range>`.

---

## Symptom

- On a phone, a dragged trim handle follows the finger, then jumps back to where it started when you let go.
- Short drags feel stuck, as if the slider had only a few steps.
- With a mouse, and in desktop emulation, the handle stays where it was let go.

## Cause

An on-screen `?probe` log in the iPhone simulator showed the sequence for one drag of the start handle from x 71 to x 111:

```
touchend  x111  start handle   ← finger lifted here
mousedown x71   slider root    ← synthetic, at the drag's start
click     x71   slider root
draft [0, …]                   ← the handle is back at the start
```

PrimeVue's Slider binds `@click="onBarClick"` on its root. It ignores a click whose target is a handle (`data-pc-section="handle"`). After a drag, though, the handle is no longer under the start point, so the target is the root. `onBarClick` then moves a handle to the click. The trim bar's own "nearer handle takes a bar tap" rule picked the dragged handle, since it had just left that spot.

The handles have `touch-action: none` (PrimeVue's own style), so the drag never scrolls the page, and WebKit treats the gesture as a tap.

## The Fix

The trim bar's wrapper in [VoiceEffectsDisplay.vue](../../src/components/voice-effects/VoiceEffectsDisplay.vue) cancels a `touchend` that comes from a handle:

```ts
function endHandleTouch(event: TouchEvent) {
  if ((event.target as Element).closest('[role="slider"]')) {
    event.preventDefault()
  }
}
```

A cancelled `touchend` stops the synthetic mouse events and the `click`. A tap on the bar does not start on a handle, so it is not cancelled and still moves the nearer handle. PrimeVue registers its `touchend` without `passive`, so the cancel is allowed. The page's own listener must not be `.passive` either.

### Why SteppedSlider was already safe

[SteppedSlider.vue](../../src/components/generic/SteppedSlider.vue) drives its drag with Pointer Events and calls `setPointerCapture` on the handle. While a pointer is captured, the click that ends it goes to the capturing element, the handle, and `handleClickCapture` ignores a click on the handle ("the end of a drag"). A one-step drag of the Voice slider in the simulator stayed put.

## Testing

- **Unit test:** `VoiceEffectsDisplay - trim by touch` checks that a `touchend` from a handle is cancelled and one from the bar is not. happy-dom never sends the synthetic tap, so the cancel is the part a test can check.
- **The test uses real timers.** Vue drops an event that bubbles up to a listener attached at the same `Date.now()`. With fake timers the clock stands still: PrimeVue's inner listener stamps the event, the outer one sees no time passed, and the handler never runs.
- **E2E can't reproduce it:** Playwright's WebKit with `hasTouch` does not send the synthetic tap.
- **Real check:** the iPhone simulator with AXe `drag` (not `swipe`, which scrolls the page instead of reaching the page's touch handlers), or a real phone.

## Rules of Thumb

- A custom touch drag must deal with the tap that iOS sends at the drag's start. Either cancel the drag's `touchend`, or capture the pointer so the click lands on the dragged element and is ignored there.
- Prefer `SteppedSlider` for one value. For two handles, the trim bar's `<PrimeSlider range>` and its `endHandleTouch` are the pattern to copy.
- "Snaps back on release" on a phone but not with a mouse: log the event sequence first. The cause is usually an event the browser adds, not the drag code.
