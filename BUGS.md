# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-12
Component: src/locales/ar.json, src/locales/hi.json (`toneDetector.tonesDetected`)
Expected: Singular wording when one tone is found, as en/da/de/fr/es/pt now have
Actual: Single plural-only form: Arabic uses the plural noun "نغمات" and Hindi the plural verb "पहचाने गए" for a count of 1; needs a native speaker (Arabic also has dual and other count forms)
Repro: Switch to Arabic or Hindi → Tone detector → Start → hold a single note
Workaround: none

2026-12-12
Component: src/components/tone-detector/toneDetection.ts (`collectSeries`, `MAX_FREQUENCY`)
Expected: A sung C5 on the Voices tab shows one card
Actual: C5 + C7 in about a quarter of readings: C5's 4th partial sits at the 2100 Hz top of the range, and when vibrato carries it over, collectSeries stops before it (`target > MAX_FREQUENCY`) while findPeaks still lists it, so it is reported as a note of its own
Repro: Tone Detector → Voices → Start → play .temp/voice-tones/out/high-C5.wav (sung C5 with vibrato) from a speaker
Workaround: none

2026-12-12
Component: src/composables/useSimulatedPitchDetection.ts
Expected: below the clarity threshold, frequency and noteInfo are null, as usePitchDetection reports them
Actual: frequency (and noteInfo) stay set on unclear frames, so debug pages show "Listening..." beside "196 Hz / 0%", and PitchStats' "-%" blank (keyed on frequency null) never shows there
Repro: /_debug/voice-tuner → drag Singer A's Clarity slider to 0%
Workaround: none
