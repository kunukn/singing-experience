# 0017 — Readable button labels

- **Status:** Superseded by [0018](0018-white-label-on-green-buttons.md)
- **Date:** 2026-12-22

## Context

In light mode the filled buttons had white labels on the 500 shades: 2.3:1 on green, 2.8:1 on orange and 3.8:1 on red, where WCAG AA asks for 4.5:1 at the buttons' 14px. 0012 noted the green and let it be. Start is the button children look for first.

## Decision

On light surfaces green and orange buttons keep their fill and get a dark label (`green-950`, `orange-950`). Red buttons keep the white label and move to `red-600`. Hover and pressed states stay where the label is still readable. Dark mode, which already has dark labels, is unchanged.

## Alternatives considered

- **White on the 700s.** Readable, but heavy: the bright green is much of the app's look.
- **White on the 600s for every colour.** Works for red (4.8:1), not for green (3.3:1) or orange (3.6:1).
- **A dark label on red too.** 4.3:1 on `red-500`, and it looks muddy.
- **Change `primary.contrastColor`.** It also colours marks that aren't text.

## Consequences

- Start is 6.5:1, Stop 4.8:1 and the orange buttons 5.6:1.
- Where Start turns into Stop, the label goes from dark to white, a cue that doesn't depend on telling green from red.
- Green stops at `green-600` when pressed, the same as on hover. Orange gets lighter on hover, not darker.
- `colouredTextContrast.test.ts` checks the four severities in every state and both themes.
