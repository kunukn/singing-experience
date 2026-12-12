# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-12
Component: src/components/tone-detector/ToneDetectorDisplay.vue (`toneDetector.tonesDetected`, all locales)
Expected: Singular for one tone ("1 tone found")
Actual: "1 tones found"; the key has no plural form and is called with `t(key, { count })`, not a plural-aware call
Repro: Tone detector → Start → hold a single note
Workaround: none
