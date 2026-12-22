# Bugs log

Out-of-scope bugs noticed during other work. One entry per bug, newest at the bottom. The bar for an entry and its format are defined in [AGENTS.md](AGENTS.md#bug-discovery-logging).

---

2026-12-22
Component: src/components/song-analyser/useTakePlayback.test.ts
Expected: `npm test` passes whenever every test passes
Actual: now and then the run fails with an unhandled "dispatchEvent: parameter 1 is not of type 'Event'", because `closeContext`'s delayed `close()` fires after happy-dom is torn down
Repro: run `npm test` repeatedly on a busy machine
Workaround: run it again
