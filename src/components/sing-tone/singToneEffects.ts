/*
 * The timing of the send-off a note gets when it was just matched. Pure, so
 * the chart is left with drawing only.
 */

/* ms — how long a matched note stays, smiling, after the next one has
 * appeared, and the last part of it, spent shrinking away. Gone before the
 * singer's next turn: the mic ignores them for DEAF_PERIOD_MS (1500) while the
 * next tone plays. */
export const HIT_NOTE_MS = 1400
const HIT_NOTE_SHRINK_MS = 200

/** Size of a matched note, `elapsedMs` after the match: 1, then down to 0. */
export function hitNoteScale(elapsedMs: number): number {
  const remainingMs = HIT_NOTE_MS - elapsedMs

  return Math.max(0, Math.min(1, remainingMs / HIT_NOTE_SHRINK_MS))
}
