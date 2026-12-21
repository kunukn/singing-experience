# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-21
Component: src/components/sing-tone/SingToneChart.vue
Expected: In Arabic, the note names sit beside the chart's lines and the feedback panel sits beside the target note.
Actual: The canvas always draws left to right, while the labels (`start-0`) and the panel (`insetInlineStart`) mirror. The names overlap the lines' right ends and the panel covers the target note.
Repro: Set the language to Arabic, open Sing Tone on a phone-sized screen and press Play.
Workaround: Turn off the note target toggle to uncover the note.
