# 0014 — Readable coloured text

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

0013 fixed green success text. The same fault was left in three other places on light surfaces: error text in `red-400` (2.8:1 on white), warnings in `orange-400` and `orange-500` (under 3:1), and text in the primary colour, which is `green-500` there (2.3:1).

## Decision

All coloured text and icons use `--app-green-text`, `--app-red-text` or `--app-orange-text`: the 700 shade on light surfaces, the 400 on dark. The primary colour is for fills and borders.

## Alternatives considered

- **The 600 shades on light surfaces.** `red-600` passes on white but misses 4.5:1 on `surface-100`, and `orange-600` and `green-600` miss it on white.
- **Darken the primary colour itself.** It would also help white text on default buttons, but `success` buttons would have to follow (0012), and the whole light theme would look heavier.
- **Change every orange at once.** Orange also marks the singer's live voice, where it matches the preview line and pairs with violet for the high voice. Reusing the warning colour would tie two meanings together.

## Consequences

`colouredTextContrast.test.ts` computes the contrast of the three variables from the theme's palette, and fails on a faint shade used as text in a component.

Still below 4.5:1 on light surfaces: the live-voice orange and violet, listed as an exception in the test, and the pitch greens, which are bound by the brightness rule in 0003. Sheet-music notes keep the primary colour, as graphics rather than text.
