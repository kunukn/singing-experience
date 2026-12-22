# 0016 — Pitch text darker than its line

- **Status:** Accepted
- **Date:** 2026-12-22

Supersedes [0006](0006-one-pitch-palette-per-theme.md).

## Context

0006 gave every pitch colour one shade per theme, for text and marks alike. It rejected "darker text, brighter fills" because that leaves two greens on one screen, and it did not measure the text. On white the clean green is 3.3:1, the slightly sharp yellow 2.9:1 and the "too high" orange 3.6:1, where WCAG AA asks for 4.5:1. Much of this text is 12–14px: cents, and the note name riding a pitch line.

## Decision

On light surfaces pitch text is one step darker than the line, trail or bar beside it. The marks keep their shades, and dark mode is unchanged.

| Meaning            | Light, marks         | Light, text         | Dark                 |
| ------------------ | -------------------- | ------------------- | -------------------- |
| Clean / on pitch   | green-600            | green-700           | green-400            |
| Sharp ramp         | yellow-600 → red-600 | amber-700 → red-700 | yellow-300 → red-400 |
| Flat ramp          | blue-600 → blue-800  | blue-700 → blue-800 | blue-400 → blue-500  |
| Too high (no ramp) | orange-600           | orange-700          | orange-400           |
| Too low (no ramp)  | blue-600             | blue-700            | blue-400             |

Everything else in 0006 stands: the shade follows the theme, and the values live in `pitchColors.ts` and `style.css`.

## Alternatives considered

- **Darken the marks too.** One green again, but green-700 is about as dark as blue-600, and thin lines are told apart by brightness (0003).
- **Darken only small text.** Large notes need just 3:1, which the green already meets. Two rules for text are harder to follow than one.
- **yellow-700 for slightly sharp.** It is an olive close to green-700, and just misses 4.5:1 on `surface-100`.
- **Keep blue-600 for flat text.** It is readable, but as bright as green-700, so clean and flat would look too alike.

## Consequences

- In light mode a note name is a little darker than its trail, on purpose. The gap shows most when slightly sharp: the text is orange and the trail golden, since no yellow is readable on white.
- The brightness gap between the clean green and the flat blues is now asked of marks only. In text it is just under 1.5×, and the hue tells them apart.
- `directionalTextColor` is for text only. `usePitchPreviewColor` returns one function for the line and one for the text.
- `colouredTextContrast.test.ts` checks the text ramp at every cent, and fails on a mark's variable used as text.
