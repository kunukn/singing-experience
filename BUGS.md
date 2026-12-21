# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-21
Component: src/components/sing-tone/SingToneChart.vue
Expected: In Arabic, the note names sit beside the chart's lines and the feedback panel sits beside the target note.
Actual: The canvas always draws left to right, while the labels (`start-0`) and the panel (`insetInlineStart`) mirror. The names overlap the lines' right ends and the panel covers the target note.
Repro: Set the language to Arabic, open Sing Tone on a phone-sized screen and press Play.
Workaround: Turn off the note target toggle to uncover the note.

2026-12-21
Component: src/components/note-rush/NoteRushPitchHistoryCanvas.vue
Expected: When a round ends, the chart freezes with the singer's avatar where they sang last.
Actual: The avatar is sometimes missing. The review scroller can settle 1-2 ms short of the end, and the avatar is hidden for any offset above 0.
Repro: On /_debug/note-rush, finish a few 10-second rounds. The avatar is missing when `data-view-offset-ms` on the scroller is 1 or 2.
Workaround: none

2026-12-21
Component: src/components/note-rush/NoteRushPitchHistoryCanvas.vue, src/utils/pitchLineRenderer.ts
Expected: In Arabic, the sung note's name sits beside the singer's dot or avatar.
Actual: The name is drawn on top of it. `textAlign: 'end'` means left-aligned once the page is right to left, so the text runs back over the dot.
Repro: Set the language to Arabic, open Note Rush and turn on "See my voice".
Workaround: none
