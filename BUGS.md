# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-12
Component: src/locales/ar.json, src/locales/hi.json (`toneDetector.tonesDetected`)
Expected: Singular wording when one tone is found, as en/da/de/fr/es/pt now have
Actual: Single plural-only form: Arabic uses the plural noun "نغمات" and Hindi the plural verb "पहचाने गए" for a count of 1; needs a native speaker (Arabic also has dual and other count forms)
Repro: Switch to Arabic or Hindi → Tone detector → Start → hold a single note
Workaround: none
