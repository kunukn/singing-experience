# Echo-Cancelled Microphone Streams Stall the Audio Output

## Executive Summary

In Chrome on macOS, opening or closing a microphone stream that has **echo cancellation on** stalls the page's audio output. Opening stalls it at once; closing stalls it about one second later. A raw stream (echo cancellation off) opens and closes without a stall.

The stall is heard as a hiccup: a held note sounds as if it is played twice, and every later note arrives late by the length of the stall. It is not a scheduling bug, and nothing in the page's JavaScript is slow when it happens.

Sing the Keys had this on every ♪ preview and every scored run while "See my voice" was on, because the idle mic (echo-cancelled) closed when the run started. The fix is to leave that mic open through the run.

Of the other programs, Notes → Listen and Melody Writer (playback and piano takes) had the same audible stall and have the same fix. SingFly plays no sound, but a stall also stops the mic input, so its bird stopped hearing the singer one second into each round; it has the same fix. Song Analyser lost 40–115 ms of a take one second in, for the same reason, and now leaves the idle mic as it is while recording. See "Other Programs".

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

A second round, with one echo-cancelled mic already open, shows it is the **first** such stream opening and the **last** one closing that stall the output:

| Operation, with one echo-cancelled mic already open               | Stall of the audio output |
| ----------------------------------------------------------------- | ------------------------- |
| Open and close a second echo-cancelled mic                        | None                      |
| Open a second one, then close the first at once (a game starting) | None                      |
| Close one, then open another 200 ms later (a game stopping)       | None                      |
| Open and close a mic with default constraints (`audio: true`)     | None                      |

So a stall needs the page to go from no echo-cancelled mic to one, or to stay at none for about a second after the last one closed.

Why the system does this is not established. The pattern fits the output device being reconfigured when an echo-cancelled capture starts or ends.

A stall stops the input as well as the output. An `AnalyserNode` fed by a raw mic, as in `usePitchDetection`, returned the same samples for as long as the clock was frozen (153 ms and 200 ms in one test), so pitch detection on any mic hears nothing during a stall.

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

## Other Programs

Measured in the same browser and on the same Bluetooth output, one start and stop each. "With sound" means the app's own output was above silence during the stall.

| Program and action                                    | "See my voice" | Stall                                          | With sound |
| ----------------------------------------------------- | -------------- | ---------------------------------------------- | ---------- |
| Notes, Listen: Start                                  | On             | 477 ms, 1.0 s after Start; 509 ms at the end   | Yes        |
| SingFly: Start                                        | On             | 334 ms, 1.0 s after Start                      | No         |
| Grace Kelly, Sing live: Sing                          | On             | 257 ms at Stop                                 | No         |
| Note Rush: Start, then Stop                           | On             | 312 ms, 1.0 s after Stop                       | No         |
| Do Re Mi, Sing Tone, Warm-up, Circle of Fifths: Start | On             | 30–85 ms at the hand-over                      | No         |
| Grace Kelly: Sing along, Harmony, Harmony chart, ♪    | On             | None above 45 ms                               | No         |
| Sing Tone, Warm-up, Circle of Fifths: Start           | Off            | 210–400 ms at once; the first tone starts late | No         |
| Do Re Mi, Note Rush, Voice Range Finder: Start        | Off            | 260–310 ms at once                             | No         |
| The same six games: Stop                              | Off            | 280–340 ms, 1.0 s after Stop                   | No         |

What this shows:

- **Notes, Listen had the same bug as Sing the Keys.** The idle mic closed when the melody started and no other mic took over. `NotesListenDisplay.vue` now keeps it open while the sequence plays, and three runs after that change had no stall.
- **Games whose own mic is echo-cancelled hand over cleanly**, as the second table above predicts.
- **SingFly and Grace Kelly "Sing live" use a raw mic**, so the idle mic closing leaves no echo-cancelled stream. They stall, but they were silent at that moment.
- **SingFly still lost input.** Its stall came one second into the round, and its pitch detection heard nothing for that long, so the bird ignored the singer. `SingFlyDisplay.vue` now keeps the idle mic open through a round; three rounds after that change, two started with Start and one with Play Again, had no stall.
- **Grace Kelly "Sing live" stalls at Stop**, after the round, so it loses no input that counts.
- **Grace Kelly is safe by accident.** The "Sing live" tab's idle mic stays open while the other tabs play, so the page never drops to no echo-cancelled mic.
- **With "See my voice" off**, a game's own mic is the first echo-cancelled stream, so the stall comes right at Start and pushes the first tone 0.3 to 0.5 s later. It is left as it is. The stall starts the moment `getUserMedia` resolves (within 2 ms, in four tries on a bare page), so it lands before any sound and before the singer is asked to sing. Sequence highlights are drawn from the audio clock (`scheduleDraw`), so they stay in step with the late tones. The only cost is a slower Start. Keeping a mic open is no fix here, because the singer turned the mic off, and waiting the stall out before the game starts would cost the same time.
- **Melody Writer had the same bug in two places.** Playback and a take with piano input open no mic, so the idle mic closing left none: playback stalled 247 and 324 ms one second in, with sound, and a piano take stalled 307 ms during its count-in. `MelodyWriterDisplay.vue` now keeps the idle mic open for both; after that change two playbacks and a piano take had no stall above 46 ms. A voice take still closes it, as the recording mic takes over, and stays clean.

- **Song Analyser lost part of the take.** Its recorder captures a raw mic through an AudioWorklet, and the idle mic closed as recording started. With no take shown, the stall came 1.0 s into the recording (96 and 97 ms), and the take came out 115 and 43 ms shorter than the time it ran. `SongAnalyserPage.vue` now leaves the idle mic as it is through a take, open or closed: opening it at Record would stall at once. Since that change, three takes, one of them "Record again", had no stall and lost nothing, and each ended as the singer stopped it, not on a mute. The stall now comes 1.0 s after Stop, when the take appears and the idle mic closes; nothing plays then unless the take is played back within that second.

Checked in the code, not measured:

- **Piano and Guitar** never close the idle mic, and **Ukulele** opens none.
- **Pitch Detector and Scale Detector** listen on an echo-cancelled mic of their own, so it takes over from the idle one. A playing sequence only hides the preview.
- **Tuner and Tone Detector** have no idle mic. Their own echo-cancelled mic opens at Start, which is the "See my voice" off case above.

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

- Do not let a page go from one echo-cancelled mic to none, or from none to one, while sound is playing or a mic is being scored, or within about a second before either starts.
- Prefer keeping such a mic open and ignoring its output over closing it.
- Handing over from one echo-cancelled mic to another is safe when the two overlap or the gap is short.
- A raw mic can be opened and closed at any time, but it does not count as a mic taking over.
- The first test for a hiccup like this is to turn the mic feature off and listen again.

## Open Questions

- The fix is not measured on the built-in speakers, and not tested on an iPhone or iPad.
- Safari and Firefox are not tested, on any platform.
- The programs checked only in the code, under "Other Programs".
- Whether a game that ends on its own plays a sound about a second after its mic closes, which would land on the stall.
- Whether an open echo-cancelled stream changes what a raw stream records beside it is not fully settled. The raw stream keeps its own settings and is not gated. In four alternations each way its noise floor was −60 to −70 dB with the echo-cancelled stream closed and −64 to −71 dB with it open, with the same shape across four bands. Nothing plays while the Song Analyser records, so echo cancellation has nothing to remove. A sung note was not compared.
- Turning "See my voice" off during a run still closes the mic, so it would still stall a second later.
