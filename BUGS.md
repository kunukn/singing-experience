# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-21
Component: src/components/note-rush/NoteRushPitchHistoryCanvas.vue
Expected: When a round ends, the chart freezes with the singer's avatar where they sang last.
Actual: The avatar is sometimes missing. The review scroller can settle 1-2 ms short of the end, and the avatar is hidden for any offset above 0.
Repro: On /_debug/note-rush, finish a few 10-second rounds. The avatar is missing when `data-view-offset-ms` on the scroller is 1 or 2.
Workaround: none
