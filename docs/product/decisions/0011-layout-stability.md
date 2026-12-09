# 0011 — Layout stability

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

Sing the Keys gained a Songs | Training switch beside its song select. Every toggle moved the page in three ways:

- **The settings row shifted sideways.** The song and range selects were as wide as their current label, and the row is centred, so a different title or range moved every control in it.
- **The lane and keyboard jumped up and down.** The octave-shift control above the keys is shown only when the range needs it, so a song with a lower range added a row and pushed everything below it down.
- **Picking a song did the same**, before the switch existed. The switch only made it frequent.

Web tooling calls this a layout shift. Google's Cumulative Layout Shift (CLS) metric ignores shifts within 500 ms of a click or key press, on the assumption that they are expected, so these never showed up in a score. They are still unexpected: the toggle is in one place and the movement in another.

## Decision

What the singer didn't move stays put. A control whose content changes is sized by its widest possible content; something that comes and goes with a setting keeps its space while hidden; a control keeps its spot when it changes role. Widths are never copied from content.

## Alternatives considered

- **Fixed widths measured from today's labels** (`w-68`, `w-34`). They stopped the shift, but the numbers were the longest current title and range label: a new song or translation would be cut off without anyone noticing.
- **A fixed-width row with `flex-1` selects.** `flex-1` only shares out a width something else has fixed, and this row is centred and sized by its content. Fixing it moves the number to the row and adds column ratios tuned to fit the labels, which is the same dependence on content. On phones the row scrolls sideways, so `flex-1` would mean one setting per screen.
- **Two selects, Songs and Training.** One choice in two controls: one select always shows nothing picked, and on phones, where labels are hidden, two unlabelled selects say nothing about which one is active.
- **A spacer `div` for the octave row.** Its height would be copied from the buttons and drift when they change. The control itself, invisible, is always exactly its own height.
- **Reserving the octave row on every piano page.** Scale Detector and others rarely or never need to shift, so they would carry an empty strip. The reservation is an opt-in prop, used by Sing the Keys, where the range changes with every song.

## Consequences

A select whose labels vary takes a sizer in its `#value` slot, a few dozen hidden elements. It is a little wider than a short label needs; that space is what keeps the row still. A hidden control keeps answering its keyboard shortcuts, since those listen on the window, so a hidden control must be harmless when used, as the octave shift is with nothing to shift to. No test guards the rule yet: happy-dom does not lay pages out, so a guard would be a Playwright spec measuring positions before and after a toggle.
