# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-21
Component: src/components/warm-up/WarmUpChart.vue
Expected: In Arabic, the note names sit beside the chart's lines and the target's name sits beside its dot.
Actual: The canvas always draws left to right while the names (`start-0`) mirror, so they overlap the lines' right ends. The target's name runs into its dot: canvas `textAlign: 'end'` means left-aligned once the page is right to left.
Repro: Set the language to Arabic, open /_debug/warm-up on a phone-sized screen and press Start.
Workaround: none

2026-12-21
Component: src/components/singfly/SingFlyCanvas.vue
Expected: In Arabic, the sung note's name sits beside the bird.
Actual: Both the bird's name and the preview line's name are drawn over the bird. `textAlign` picks `start`/`end` by `isRtl`, but those already follow the page's direction, so the side flips twice.
Repro: Set the language to Arabic, open /_debug/singfly and press Start.
Workaround: none
