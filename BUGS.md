# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-08
Component: src/components/notes/NotesListenDisplay.vue (idle mic closes when the melody starts)
Expected: Notes → Listen plays its notes evenly.
Actual: With "See my voice" on, the audio output stalls about 1.0 s after Start (477 ms measured on a Bluetooth output in Chrome on macOS) and again at the end, so a note is cut and the rest arrive late. Same cause as docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md.
Repro: Chrome on macOS, mic allowed, "See my voice" on, open Notes → Listen, press Start and listen about a second in.
Workaround: Turn "See my voice" off before pressing Start.
