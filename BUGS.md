# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-21
Component: src/components/singfly/SingFlyCanvas.vue
Expected: In Arabic, the sung note's name sits beside the bird.
Actual: Both the bird's name and the preview line's name are drawn over the bird. `textAlign` picks `start`/`end` by `isRtl`, but those already follow the page's direction, so the side flips twice.
Repro: Set the language to Arabic, open /_debug/singfly and press Start.
Workaround: none
