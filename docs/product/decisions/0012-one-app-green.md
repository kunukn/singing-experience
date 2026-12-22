# 0012 — One app green

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

In the Choir Maker, the Play button and the track switches below it were two different greens. The theme never set a primary colour, so switches, sliders and default buttons had Aura's emerald, while `severity="success"` buttons had its green. A main action may use either severity, so even Start buttons differed between programs.

## Decision

The primary colour is `green`, the palette `success` already uses. It is set once, in `theme.ts`.

## Alternatives considered

- **Keep emerald, and drop `success` from the buttons.** Every button would need changing, and the next `success` would bring the second green back. The pitch colours and most hand-coloured greens in the app are already `green`.
- **Change only the Choir Maker's Play button.** It would match its switches, and no longer match Play in the Song Analyser.
- **A primary that isn't green.** It would set the controls apart from "in tune", but it changes how the whole app looks, and blue, yellow, orange and red are pitch colours too.

## Consequences

Controls match without per-component colours. White text on the light-mode green has slightly less contrast than on emerald (2.3:1, was 2.5:1), as on every `success` button before.

In dark mode the primary colour is now exactly the clean pitch green, `green-400`; it was a near match before. In the Grace Kelly Challenge the note being played and a note sung right therefore share a colour there. The sung note's label and the pitch line still tell a hit from a miss.

The program icons keep emerald as one of their tile colours: those tell programs apart and are not controls. No test guards the rule.
