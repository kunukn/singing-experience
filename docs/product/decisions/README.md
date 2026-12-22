# Product Decision Records

Why the product rules in [design-rules.md](../design-rules.md) are what they are, including the options that were tried and rejected, so a settled question isn't reopened without new information.

Records are append-only. To change a decision, add a new record and mark the old one `Superseded by NNNN`; then update the rule in `design-rules.md`.

| #                                                     | Decision                              | Status             |
| ----------------------------------------------------- | ------------------------------------- | ------------------ |
| [0001](0001-pitch-accuracy-tiers.md)                  | Pitch accuracy tiers: 10/20/50¢       | Accepted           |
| [0002](0002-vertical-ordering.md)                     | More at the top                       | Accepted           |
| [0003](0003-pitch-colours.md)                         | Green clean, warm sharp, blue flat    | Accepted           |
| [0004](0004-copy-tone.md)                             | Child-friendly copy                   | Accepted           |
| [0005](0005-button-conventions.md)                    | Button conventions                    | Accepted           |
| [0006](0006-one-pitch-palette-per-theme.md)           | One pitch palette per theme           | Superseded by 0016 |
| [0007](0007-program-header.md)                        | One program header                    | Accepted           |
| [0008](0008-drop-stored-scores-that-no-longer-fit.md) | Drop stored scores that no longer fit | Accepted           |
| [0009](0009-game-cues-point-at-the-target.md)         | Game cues point at the target         | Accepted           |
| [0010](0010-one-icon-per-toggle.md)                   | One icon per toggle                   | Accepted           |
| [0011](0011-layout-stability.md)                      | Layout stability                      | Accepted           |
| [0012](0012-one-app-green.md)                         | One app green                         | Accepted           |
| [0013](0013-readable-green-text.md)                   | Readable green text                   | Accepted           |
| [0014](0014-readable-coloured-text.md)                | Readable coloured text                | Accepted           |
| [0015](0015-readable-live-voice-text.md)              | Readable live-voice text              | Accepted           |
| [0016](0016-pitch-text-darker-than-its-line.md)       | Pitch text darker than its line       | Accepted           |
| [0017](0017-readable-button-labels.md)                | Readable button labels                | Superseded by 0018 |
| [0018](0018-white-label-on-green-buttons.md)          | White label on green buttons          | Accepted           |

## Template

```markdown
# NNNN — <decision in a few words>

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD

## Context

What problem or observation prompted this. Who is affected.

## Decision

The rule, in one or two sentences.

## Alternatives considered

What else was tried or proposed, and why it lost.

## Consequences

What this makes easier or harder; what guards it (tests, helpers).
```
