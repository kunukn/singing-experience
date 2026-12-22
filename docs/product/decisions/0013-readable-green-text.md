# 0013 — Readable green text

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

End-screen headings, scores and ✓ marks used `green-400` or `green-500` in both themes. On white those reach a contrast of only 1.7:1 and 2.3:1. WCAG AA asks for 4.5:1, or 3:1 for large text. The colour example in `AGENTS.md` recommended `green-400` for success text, so new programs kept copying it.

## Decision

Green success text and icons use one variable, `--app-green-text`: `green-700` on light surfaces, `green-400` on dark.

## Alternatives considered

- **`green-600` on light surfaces.** It is 3.3:1 on white: enough for a heading, too little for the 14px tally and results.
- **Reuse `--pitch-clean`.** It is `green-600` on light surfaces, and it means "in tune".
- **Darken `--pitch-clean` to `green-700` and use it for both.** The clean green must stay clearly brighter than the flat blues (0003), and `green-700` is about as dark as `blue-600`.
- **A `dark:` pair at every use.** It works, but it is easy to forget the light half, which is how this started.

## Consequences

Success text is 5.0:1 on white and at least 4.5:1 on the light greys up to `surface-100`. In light mode it is one step darker than the pitch green.

Text in `--p-primary-color`, such as the group labels in dropdowns, is still `green-500` on light surfaces (2.3:1). It was left for a separate change. No test guards the rule.
