# 0015 — Readable live-voice text

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

0014 left out the singer's live voice, because its text matched the preview line. That text is `orange-400`, or `violet-400` for the duet high voice: 2.3:1 and 2.7:1 on white. The labels drawn on a canvas were also faded to 80–90%, which took them down to about 2:1. They show mostly during games, when the cents colours are off.

## Decision

The text gets its own variables, `--voice-low-text` and `--voice-high-text`: the 700 shade on light surfaces, the 400 on dark. The lines and dots stay as they were. Canvas labels use the same shades at full opacity, and the red out-of-range label follows `--app-red-text`.

## Alternatives considered

- **Darken the line with the text.** The line is a wide mark that is easy to see, and a heavy one would compete with the notes under it. The hue alone ties the text to it.
- **Reuse `--app-orange-text`.** It has the same shades today, but it means a warning. A retune of one shouldn't move the other.

## Consequences

`colouredTextContrast.test.ts` covers the new variables, and checks that the literals in `pitchLineRenderer.ts` match them. Its live-voice exception is gone. Note Rush's streak counter, also `violet-400`, is now the only one.

In light mode the text is a darker orange or violet than its line.
