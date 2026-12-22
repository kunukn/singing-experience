# 0018 — White label on green buttons

- **Status:** Accepted
- **Date:** 2026-12-22

Supersedes [0017](0017-readable-button-labels.md).

## Context

0017 kept green buttons bright in light mode and gave them a dark label. On the page the dark label looked out of place, beside a red Stop with a white one. White needs a darker green to be readable: 4.5:1 (WCAG AA) at the buttons' 14px.

## Decision

On light surfaces every filled button keeps a readable label in every state:

| Button | Label        | Fill         | Contrast |
| ------ | ------------ | ------------ | -------- |
| Green  | White        | `green-700`  | 5.0:1    |
| Red    | White        | `red-600`    | 4.8:1    |
| Purple | White        | `purple-600` | 5.4:1    |
| Orange | `orange-950` | `orange-500` | 5.6:1    |

Green, red and purple get darker on hover, orange gets lighter. Dark mode is unchanged: dark labels on the 400s.

## Alternatives considered

- **Dark label on `green-500`** (0017). The most readable at 6.5:1, but it didn't look right.
- **White on `green-600`.** Brighter, but 3.3:1.
- **The lightest green that passes with white** (`#16883f`, 4.5:1). Hardly different from `green-700`, and a colour outside the palette.

## Consequences

- Green buttons match the active tab and green text, and are deeper than the primary green on sliders and switches.
- Start and Stop both have white labels, so the label no longer helps tell them apart. The word does.
- `colouredTextContrast.test.ts` checks every severity in every state and both themes.
