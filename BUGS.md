# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-22
Component: e2e/voice-layers.spec.ts ("dragging a track moves it and leaves the other alone")
Expected: The test passes whenever a drag leaves the other track alone.
Actual: It often fails (12 of 15 runs on f1c7c087): the other track's `y` differs by a few pixels, because it is first measured while the page is still sliding into place.
Repro: `npx playwright test voice-layers -g "dragging a track moves" --repeat-each=15 --workers=3`
Workaround: Run it again.
