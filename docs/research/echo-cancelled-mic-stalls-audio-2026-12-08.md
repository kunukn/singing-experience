# Echo-Cancelled Microphone Streams Stall the Audio Output

## Executive Summary

In Chrome on macOS, opening or closing a microphone stream that has **echo cancellation on** stalls the page's audio output. Opening stalls it at once; closing stalls it about one second later. A raw stream (echo cancellation off) opens and closes without a stall.

The stall is heard as a hiccup: a held note sounds as if it is played twice, and every later note arrives late by the length of the stall. It is not a scheduling bug, and nothing in the page's JavaScript is slow when it happens.

Sing the Keys had this on every ♪ preview and every scored run while "See my voice" was on, because the idle mic (echo-cancelled) closed when the run started. The fix is to leave that mic open through the run.

All measurements were made on 2026-12-08.

---

## Symptom

- About 0.85 s after the first note of a ♪ preview, the sound cuts out briefly and comes back. In three recordings, of two songs and two sounds, it was at +0.84 s to +0.87 s.
- The notes after it are late by a constant amount: 33 ms in one recording on the built-in speakers, roughly 60–80 ms in another.
- A second stall follows about 0.15 s after Stop, when the idle mic reopens. Nothing is playing then, so it is not heard.
- It rarely happens while another app, such as Voice Memos, is recording.
- Other apps playing at the same moment are not affected.

## Cause

Measured on a page with nothing but an `AudioContext` playing a quiet oscillator, in Chromium 158 on macOS, with the MacBook Pro microphone and a Bluetooth headset as the output:

| Operation                                                     | Stall of the audio output |
| ------------------------------------------------------------- | ------------------------- |
| Raw mic (echo cancellation off): open, then close             | None                      |
| Echo-cancelled mic: open                                      | About 200 ms, at once     |
| Echo-cancelled mic: close                                     | About 230 ms, 1.0 s later |
| A second `AudioContext`: open, then close                     | None                      |
| Raw mic opened and closed while an echo-cancelled mic is open | None                      |

Why the system does this is not established. The pattern fits the output device being reconfigured when an echo-cancelled capture starts or ends.

The stall was longer on the Bluetooth output (150–380 ms in the app) than in the recordings made on the built-in speakers (33 ms and roughly 60–80 ms).

In the app the echo-cancelled stream is the idle preview's: `useIdlePreview` asks `usePitchDetection` for `softRawAudio`, which keeps echo cancellation on. A scored run's own mic is `rawAudio`, with echo cancellation off.

## What It Is Not

Each of these was tested and ruled out:

- **Note scheduling.** The stall falls in the middle of a note, where nothing is scheduled.
- **The output buffer size.** A larger `latencyHint` changes nothing.
- **Tone.js housekeeping.** `PolySynth` runs a clean-up pass one second after a synth is created, which is the same moment. The stall stays with that pass switched off.
- **A silent, idle output.** Keeping the output from ever being exactly silent changes nothing.
- **A busy main thread.** There are no long animation frames, and timers keep firing every 4 ms through the stall.

## The Fix in Sing the Keys

`SingTheKeysDisplay.vue` passes `isIdleMicClosed` to `useIdlePreview` in place of `isPlaying`. Off iOS it is always false, so the idle mic stays open through a run and the page only stops drawing from it. The run's raw mic opens and closes beside it.

iOS and iPadOS keep the old behaviour, through `isPlaybackQuietWhileMicOpen()` in `microphoneStream.ts`: there an open mic plays the synths at call level, so the mic has to close before a melody plays.

Measured in the app with "See my voice" on, five runs each:

| Run            | Before the fix                | After the fix                    |
| -------------- | ----------------------------- | -------------------------------- |
| ♪ preview      | Stalled in 5 of 5, 150–240 ms | No stall in 5 of 5, within 10 ms |
| Scored (Start) | Stalled in 5 of 5, 150–380 ms | No stall in 5 of 5, within 10 ms |

Both columns were measured on the Bluetooth output.

## How to Measure It

Chrome's underrun counter (`AudioContext.playbackStats`) does not count these stalls, and a tap on the page's own output sees a perfect stream: the device stops asking for audio, so no sample is lost. Comparing the audio clock with the wall clock shows it:

```js
const context = new AudioContext()
const start = { wall: performance.now(), audio: context.currentTime }
setInterval(() => {
  const wallMs = performance.now() - start.wall
  const audioMs = (context.currentTime - start.audio) * 1000
  /* Grows by the length of each stall, and never comes back. */
  console.log(Math.round(wallMs - audioMs))
}, 100)
```

Any `AudioContext` on the page shows the stall, not only the one that is playing.

## Rules of Thumb

- Do not open or close an echo-cancelled mic while sound is playing, or within about a second before it plays.
- Prefer keeping such a mic open and ignoring its output over closing it.
- A raw mic can be opened and closed at any time.
- The first test for a hiccup like this is to turn the mic feature off and listen again.

## Open Questions

- The fix is not measured on the built-in speakers, and not tested on an iPhone or iPad.
- Safari and Firefox are not tested, on any platform.
- Other programs that use `useIdlePreview` and play sound may have the same stall. None was checked.
- Whether an open echo-cancelled stream changes what a raw stream records beside it is not settled. The raw stream keeps its own settings and is not gated, but room noise varied too much to compare levels.
- Turning "See my voice" off during a run still closes the mic, so it would still stall a second later.
