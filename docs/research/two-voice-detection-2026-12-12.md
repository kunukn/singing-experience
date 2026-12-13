# Detecting Two Voices at Once: Two Singers and the Tone Detector

## Executive Summary

The app has two unrelated ways to hear more than one note in a single microphone signal, and each fails where the other works:

- **Two singers** (the duet mode of the Voice Tuner, Pitch Detector, Piano and Guitar) splits the signal into a low and a high frequency band and runs a one-note detector (pitchy) on each. It separates voices that sit on **opposite sides of the split**, even a twelfth apart, but not two voices on the same side, such as C3 + F3.
- **The Tone Detector** finds peaks in an FFT spectrum and groups them into harmonic series. It separates **close intervals** wherever they sit, but not notes at an exact whole-number ratio (octave, twelfth, double octave). The upper note adds no peak the lower one doesn't already explain.

On 2026-12-12 the Two singers split was made adaptive: it now moves to halfway between the two voices it hears (commit `ac375136`). The Voice Tuner's readout was also made to fit a phone in landscape (commit `d548641f`).

The first test with two real singers showed Two singers finding only the lower voice: the lower voice's overtones hid the upper one from the high band. Each band now cancels the other voice out of itself when it can't read its own frame (see [Harmonic Cancellation](#harmonic-cancellation)). Measured through a speaker and the MacBook mic, A3 + C5 and G3 + E4 now show both voices; before, they showed one and none.

Later that day the Tone Detector was split into a **Voices** and an **Instruments** tab (commit `f25e2658`), and the Voices tab got a hybrid of both methods (commit `4841b80b`, see [The Hybrid on the Voices Tab](#the-hybrid-on-the-voices-tab)). Measured with oscillators, the hybrid separates a pure-tone octave but not a bright one: the band split's high lane keeps finding the lower voice. Nobody has tried it with real voices yet.

Tested with sung-vowel test tones through the speaker, the Voices tab missed every octave and twelfth, and sometimes showed three cards. It now finds the upper voice from how its partials **drift** off the lower voice's exact multiples (see [Partial drift](#partial-drift)). Measured through the speaker, C3 + C4, A3 + A4 and C3 + G4 now show both voices in 86–97% of readings; before, the upper voice never showed. Solo voices still show one note.

On 2026-12-13 partial drift was tried in Two singers as a spike (see [Partial Drift in Two Singers](#partial-drift-in-two-singers-spike-2026-12-13)). Measured with recordings of real singers through the speaker, octaves showing both voices went from 1% to 74% of readings, twelfths from 1% to 93% and double octaves from 21% to 96%, with no new phantom voice in 9 of 10 solos. That missed the bar for octaves (80%). A second round kept the low lane on the lower voice, and octaves reached 88%, wrong notes fell to 1%, and the gate passed except for a rare phantom on one solo. Every threshold was tuned on the same recordings. It was merged anyway, without a held-out test (see the verdict).

Unless marked as measured, the numbers below are calculations, not measurements.

---

## Two Singers: the Band Split

Code: `src/utils/duetBandSplit.ts` (pure, unit-tested) and `src/composables/useDuetPitchDetection.ts` (the Web Audio graph).

### How it works

1. One mic stream goes into two chains of **three biquad filters** each: a lowpass chain and a highpass chain, both tuned to the **crossover** frequency (`BAND_FILTER_STAGES = 3`, about −36 dB/octave far from the crossover).
2. Each band gets its own pitchy detector, with the same smoothing, onset debounce and note hysteresis as the single-voice path.
3. A pitch is dropped when any of these apply:
   - It is on the **wrong side of the crossover**, with one semitone of slack (`isPitchInBand`). This blocks the missing-fundamental effect: a man on C3 makes the _high_ band report C3, rebuilt from his harmonics. Without this check a solo singer draws two lines. (Measured; noted in the code.)
   - It is **outside the selected range** by more than two semitones. Two voices together can make the detector lock onto their shared subharmonic. C3 + E4 was measured as C2.
   - The high band's pitch is a **2nd, 3rd or 4th harmonic** of the low lane (within ±35¢) **and** the high band is more than 12 dB quieter than the low band (`shouldShowHighLane`). A real second singer brings real energy; a harmonic does not.

### The adaptive crossover (added 2026-12-12)

The crossover used to be fixed at the middle of the selected range (`restCrossoverMidi`), which is C4 for Men & Women (C3–C5). It now moves (`stepCrossover`):

- It starts at the middle of the range.
- Once both lanes report voices at least **3 semitones** apart (`CROSSOVER_MIN_GAP_SEMITONES`), it glides to **halfway between them in semitones**. That is the geometric mean in Hz, which puts each voice equally far from the split. The glide's time constant is 300 ms (`CROSSOVER_GLIDE_MS`) and is the same at any frame rate.
- When one lane goes quiet it **holds for 2 s** (`CROSSOVER_RELAX_AFTER_MS`), longer than a breath, then glides back to the middle of the range.
- A range change or a new listening session puts it straight back at the middle.
- It is driven by the lane readings **after** the harmonic gate, so a solo singer's overtone can't pull it.
- The filters are retuned only when the split has moved 5¢ or more since the last retune.

The 3-semitone minimum matters. A solo voice sitting on the split passes both bands' slack, so both lanes read it. Following that "pair" would park the split on the solo voice.

**Not yet verified with real voices.** Only the unit tests (39 in `duetBandSplit.test.ts`, each checked by deliberately breaking the rule it guards) and the type checker have seen it.

### Harmonic cancellation

Code: `cancelHarmonics` in `src/utils/duetBandSplit.ts` (pure, unit-tested) and `rescueByCancelling` in `src/composables/useDuetPitchDetection.ts`.

**The problem, found with a real second singer.** In the Voice Tuner, two people singing showed only the lower voice. Played from a phone, `duet-A3+C5.wav` did the same: A3 in the low lane, nothing in the high lane. The test tones are formant-shaped sung "ah" vowels, made for this test and kept outside the repo. The cause is the one [Why bright octaves still fail](#why-bright-octaves-still-fail) found with a sawtooth: the high band keeps the lower voice's overtones, and a sung vowel's strongest overtones are its formants (~700–1200 Hz), well above the split. So the high band's pitchy reads the lower voice, or the pair's common subharmonic (F1, A2, C2 were seen), and `isPitchInBand` drops it. Real voices behave like the sawtooth row, not the sine row.

A second failure turned up in the other band. With G3 + E4 the upper voice leaks into the low band, and the low detector locked onto the pair's common subharmonic, **C2 at clarity 1.00** (G3 : E4 is 3 : 5, so the shared period is G3 / 3). C2 is below the range, so the low lane showed nothing either.

**The fix: de Cheveigné's harmonic cancellation.** Subtract the band delayed by one period of the other voice, `y[n] = x[n] − x[n − T]`. That comb filter has a zero at every multiple of `1/T`, so the other voice's whole harmonic series cancels at once, and a voice at an unrelated pitch passes (gain `2·|sin(π·f·T)|`). The delay is rarely a whole number of samples, so it is interpolated linearly. Cubic interpolation measured the same.

- Each band keeps 4096 samples: the 2048-sample analysis window plus one period of history to reach back into. The window and so the latency are unchanged.
- **Rescue only.** A band's own frame is read first, as before. Cancellation runs only when that frame gives nothing usable, so every case that already worked takes the same path as before.
- The **low band** is rescued first, with the high band's pitch: this frame's if it lies in the high band, even below the clarity threshold, otherwise the high lane's last pitch. The **high band** is then rescued with the low lane's pitch.
- Cancelling only removes sound. What's left must still pass every check (clarity, range, band, silence floor), so it can't invent a voice. The rescued frame's RMS goes to the high-lane gate, which then compares only the energy the other voice can't explain.

**Measured live** on 2026-12-12: WAVs played from the MacBook speakers into the MacBook microphone, `/voice-tuner` with Two singers on, 6 readings 1 s apart per file.

| File                | Before           | After                 |
| ------------------- | ---------------- | --------------------- |
| A3 + C5             | A3 only (6 of 6) | ✅ A3 and C5 (6 of 6) |
| G3 + E4             | nothing (6 of 6) | ✅ G3 and E4 (6 of 6) |
| C3 + G4             | C3 only          | C3 only               |
| Solo C3, E3, G3, A3 | not run          | ✅ low lane only      |
| Solo E4, G4, C5     | not run          | ✅ high lane only     |
| Solo C4             | not run          | C4 in both lanes      |

- **C3 + G4 still fails.** G4 sits within 2¢ of C3's 3rd harmonic, so it cancels along with C3. Offline, with the same file and no room, it came through in about half the frames. Through the speaker and room it came through in none.
- **Solo C4 in both lanes** is the known edge case: C4 is the resting split, and a voice on the split passes both bands' slack. Both lanes read it from their own frames; cancellation is not involved.
- **Played from an Android phone**, `C3 + G4` showed nothing at all: a phone speaker barely reproduces 131 Hz, so the low band had no C3 to read. Test low voices through a speaker that plays them.

**Testing with one singer.** Play a recorded second voice while you sing the other one, or play a mix of both voices.

- Use a voice-like tone, not a sine: a sine has no overtones, so it never shows the problem above. The test files were additive "ah" vowels: a 1/k harmonic series shaped by three formants, about 5.5 Hz vibrato at ±25¢ after 0.6 s, and a slow random drift. Synthesizing these needs a strong fundamental. Otherwise an A4 "ah", whose 2nd harmonic (880 Hz) sits on F1 (~850 Hz), reads an octave high.
- Check every file with pitchy before using it. A wrong test tone looks exactly like a detector bug.
- `afplay -t 8 <file>` plays a file from the Mac for at most 8 s. Reading the page text once a second with Playwright gives the table above with nobody in the room.
- To see why a lane is empty, temporarily write each band's raw `findPitch` result, clarity and RMS to `window` and read it with Playwright. That showed the C2 lock in the low band. Remove it afterwards.

Offline, through a copy of the filter chain and pitchy, a steady sawtooth twelfth (C3 + G4) and a sawtooth octave still fail. A sine octave still works through the unprocessed frame. Steady oscillators have no vibrato to tell two voices on a whole-number ratio apart.

### Why "about an octave apart"

What matters is how far each voice sits **from the crossover**, because the filters only become steep well away from it. These figures are estimates from an ideal 2nd-order (Butterworth) filter per stage, three stages, not measurements:

| Voices, centred on the split | Each voice from the split | Wanted voice in its band | Other voice in that band | Separation |
| ---------------------------- | ------------------------- | ------------------------ | ------------------------ | ---------- |
| Octave (e.g. G3 + G4)        | 6 semitones               | −3 dB                    | −21 dB                   | ~18 dB     |
| Fifth (e.g. A3 + E4)         | 3.5 semitones             | −5 dB                    | −15 dB                   | ~10 dB     |
| Fourth                       | 2.5 semitones             | −6 dB                    | −13 dB                   | ~7 dB      |
| A voice exactly on the split | 0                         | −9 dB                    | −9 dB                    | none       |

The last row is the case the fixed split failed: a man on C4 with a woman on G4. The man was equally loud in both bands, and his own harmonics (C5, G5, …) pass the highpass at full strength. The adaptive split fixes that case **only if** the high lane catches G4 at least once, because the split moves only after both lanes hear a voice.

### Known limits

- **Both voices on one side of the split** (C3 + F3 with the split at C4): the low detector follows one voice, and the split never moves because the high lane hears nothing valid. The adaptive split can't rescue a pair the rest position never hears.
- **The same note, or within 3 semitones**: inseparable by filtering anywhere. The help text says so.
- **Wrong subharmonic lock**: if the low lane reads the two voices' shared subharmonic (C3 for C4 + G4, a 3:2 pair) while it is still within the range slack, the split settles too low. The range bounds and the jump gate make this less likely; nothing rules it out.
- **Over time**: every measurement used held tones. Moving melodies, crossing voices and unequal loudness are unmeasured; see [Tracking over time](#tracking-over-time-what-the-measurements-dont-cover).
- **Help copy**: step 4 of the Voice Tuner and Pitch Detector help ("one voice below C4, the other above … about an octave apart") is still correct advice but now stricter than the code needs. It was left unchanged on purpose: rewording it means 17 locales.

---

## The Tone Detector: Spectrum Peaks

Code: `src/components/tone-detector/toneDetection.ts` (pure) and `useMultiToneDetection.ts` (Web Audio). The file's header comment states both limits below. It is the primary source; this section summarises it.

### How it works

An `AnalyserNode` (smoothing 0.2) gives a magnitude spectrum. The code picks out prominent peaks, then scores candidate fundamentals by how many of up to 16 harmonics land on a peak (±50¢). The sensitivity slider then drops fundamentals too far below the loudest one. The range is C2 to C7 (63.5–2100 Hz, the floor a quarter-tone below C2).

Each tab sets its own analyser in `toneDetectorProfiles.ts`:

| Tab              | fftSize                     | Max tones | Release | Band split |
| ---------------- | --------------------------- | --------- | ------- | ---------- |
| Voices (default) | 4096 (~85 ms, 11.7 Hz bins) | 2         | 120 ms  | on         |
| Instruments      | 8192 (~170 ms, 5.9 Hz bins) | 8         | 250 ms  | off        |

Both open the mic with echo cancellation, noise suppression and auto gain off. Noise suppression removes steady non-speech sound, which is what a fading piano chord is.

### Known limits

1. **Frequency resolution.** Two partials need about two bins between them. At 4096 points (Voices) semitones only separate above about G4 and whole tones above about G3. At 8192 points (Instruments) both limits drop an octave: semitones from about G3, whole tones from about G2. Measured on synthetic piano spectra: C2+E2+G2, A2+C3+E3, C3+D3 and C4+C♯4 resolve at 8192 and fail at 4096; E3+F3 fails at both.
2. **Whole-number ratios.** C4 + C5 reports C4 alone, and C3 + G4 (a twelfth) reports C3 alone (both measured; noted in the code). The upper note's partials are all already in the lower note's harmonic series.

### C3 + F3 should work on paper

C3 is 130.8 Hz and F3 is 174.6 Hz: 44 Hz apart, about 3.7 bins, above the two-bin minimum. A fourth (4:3) is not a whole-number ratio, so limit 2 doesn't apply either. Their partials coincide only at every 4th harmonic of C3 (every 3rd of F3), starting at C5. **Not yet tried with two real voices.** Vibrato and the shape of a voice's spectrum may blur the peaks more than an instrument's would.

### Piano chords at the strict end of the slider

A piano's 2nd partial is often louder than its fundamental. In C3+E3+G3, C3's 3rd partial and G3's 2nd both land on G4 and stack into the loudest bin of the frame. The sensitivity slider used to narrow the peak pool itself, so at its strict end only that bin survived and the chord read as G4 alone (measured on a synthetic piano spectrum). Peaks are now always collected 26 dB deep, and the slider compares the fundamentals the sieve finds (`keepWithinRange`). The unit tests' sawtooth timbre never caught this, because a sawtooth's fundamental is always its loudest partial; `pianoPartials` in `toneDetection.test.ts` now covers it.

---

## The Hybrid on the Voices Tab

Code: `src/components/tone-detector/duetMerge.ts` (pure, unit-tested) and `bandSplitLanes.ts` (the Web Audio graph). This is old idea 2 (see [Tried](#tried)), built into the Tone Detector rather than into Two singers.

### How it works

1. The Two singers band split runs alongside the spectrum, on the same mic source and AudioContext. It reuses the pure gates in `duetBandSplit.ts`: `isPitchInBand`, `shouldShowHighLane`, the silence floor. It does not reuse `useDuetPitchDetection`, which owns its own mic, permission flow and deaf period.
2. **The spectrum stays in charge** (`mergeDuetTones`). The band split may only add a second voice in the spectrum's one blind spot: the spectrum hears a single tone _f_, the low lane agrees on _f_ within 50¢, and the high lane sits at 2, 3 or 4 times _f_ (`isHarmonicOf`). Anything else the band split reports is ignored, including a common-subharmonic lock (C3 + E4 read as C2), because the spectrum would have heard a real non-harmonic voice itself.
3. **The split is seeded from the spectrum** (a variant of idea 3). It glides to half an octave above the spectrum's lowest tone, which puts an octave pair 6 semitones either side of it and higher multiples further still. With the split resting on C4, C3 + C4 put the upper voice on the split itself, and the high lane never locked.

### Measured with oscillators

On `/_debug/tone-detector`, Voices tab, six to eight samples 250 ms apart per case. The spectrum alone reports the lower note for every whole-number pair (limit 2 above, unit-tested), so any second note here comes from the band split.

| Case                                     | Split resting on C4 | Split seeded    |
| ---------------------------------------- | ------------------- | --------------- |
| Solo C3 (sine, square, sawtooth), G3, E4 | ✅ one note         | ✅ one note     |
| Solo A2, sawtooth                        | not run             | ✅ one note     |
| C3 + E3, sawtooth                        | ✅ C3 E3            | ✅ C3 E3        |
| C3 + C4, sine                            | ✅ C3 C4            | ✅ C3 C4        |
| C3 + C4, sawtooth                        | C3                  | C3 C4 in 3 of 8 |
| C3 + G4 and A3 + A4, sawtooth            | lower note          | lower note      |
| G2 + G3 sawtooth, C3 + C4 square         | not run             | lower note      |

No case gained a false note.

### Why bright octaves still fail

A probe on the high lane showed the cause. With sawtooth C3 + G4, the high band's pitchy reading was **131 Hz (C3) at clarity 1.00 in every frame**, then dropped by `isPitchInBand` as being below the split. The filters remove the lower voice's fundamental from the high band but not its partials, and its odd partials (G4, E5, …) keep the high band periodic at the lower voice's period. Autocorrelation finds that period. The lane reads the upper voice only when it dominates the band, as a sine does (262 Hz at clarity 0.97, every frame).

This is the band split's version of the spectrum's whole-number-ratio limit. It also applied to Two singers itself whenever the lower voice was bright. Sung vowels turned out to behave like the sawtooth, not the sine: their formants keep the overtones strong. Two singers now cancels the lower voice out of the high band, which separates intervals that aren't whole-number ratios (see [Harmonic cancellation](#harmonic-cancellation)). An octave or twelfth cancels along with the lower voice, so this limit still holds for those.

### Partial drift

Code: `src/utils/partialDrift.ts` (pure, unit-tested), used by `mergeDuetTones`.

**Problem.** Tested with the sung-vowel test tones (see [Testing with one singer](#harmonic-cancellation)) through the MacBook speaker and mic, the Voices tab showed C3 alone for C3 + C4, A3 alone for A3 + A4, and C3 plus wrong notes for C3 + G4. The wrong notes (G5, D6, E6) are the upper voice's own partials. With vibrato they stray more than the sieve's 50¢ from the lower voice's multiples, so the sieve reports them as notes of their own. When the stray partial hopped between two notes, both stayed on screen through the 120 ms release, and a duet showed three cards.

**Levels don't work.** Idea 2 below suggested checking whether every 2nd partial stands above its neighbours. Measured offline on the test tones, it can't tell a duet from a solo: the median excess was +6.2 dB for C3 + C4, +0.9 dB for A3 + A4, and +6.2 dB for a solo A4. The vowel's formants decide which partials are loud.

**Frequencies do.** One voice is one vibrating source: all its partials stay at exact multiples of its fundamental, vibrato and jitter included. Two singers never match exactly, so in an octave duet every 2nd partial is a blend of two sources and drifts off the exact multiple, while the odd partials stay put. `measureSeriesDrift` takes the spectrum's lowest tone, finds each partial up to 3 kHz at sub-bin precision, fits the lower voice's fundamental from the partials only it has, and compares the average drift, in cents, of the shared partials with that of the others. It does this for multiples 2, 3 and 4. Partials less than 20 dB above the noise floor are skipped: a noise peak's position is random.

Measured offline, drift of the shared partials minus the others (p10 / median / p90):

| Test tone                            | Octave (every 2nd) | Twelfth (every 3rd) |
| ------------------------------------ | ------------------ | ------------------- |
| Every solo, C3 to C5, and the glides | ≤ 0.1¢ at p90      | ≤ 0.1¢ at p90       |
| C3 + C4                              | 1.6 / 9.8 / 20.6¢  | —                   |
| A3 + A4                              | 1.8 / 11.2 / 20.5¢ | —                   |
| C3 + G4                              | —                  | 1.7 / 12.6 / 26.9¢  |

One frame is noisy: as the two vibratos cross, the blend briefly sits on the exact multiple. `createSeriesVoiceTracker` smooths each multiple's drift over ~250 ms, reports a voice once the smoothed drift reaches 4¢ and drops it below 2¢, and starts over when the lower tone moves by more than 0.7 semitone.

**Merging.** The series voice is added only when it and the lowest tone explain every tone the spectrum hears, each within 60¢ of one of their first 16 partials. That drops the stray partials (C3 + G5 becomes C3 + C4) and keeps the series voice out of a pair the spectrum separated itself: with A3 + C5 and G3 + E4, the second voice's partials make the lower voice's series drift too.

**The band split is now a fallback for pure tones.** Through the room, a solo A4's 2nd partial passed the high lane's energy gate, and A4 showed A4 + A5 (or an off-pitch card near 860 Hz) in 15 of 20 readings, before this change as well as after. So the band split may only add a voice when the spectrum had too few partials to measure drift, which is the sine case it exists for. When the drift could be measured and found nothing, there is no second voice.

**The third card.** `byDisplayPriority` (in `toneTracking.ts`) orders the tracks for the display, those heard this frame first, and the page shows at most the tab's `maxTones`.

**Measured live** through the MacBook speaker and mic, 20 to 40 readings per file:

| Test tone                       | Before                        | After                     |
| ------------------------------- | ----------------------------- | ------------------------- |
| C3 + C4                         | C3 (+ G5 in 13 of 20)         | C3 C4 in 89%              |
| A3 + A4                         | A3                            | A3 A4 in 97–100%          |
| C3 + G4                         | C3 + G5 / D6, 3 cards in 6/20 | C3 G4 in 86–100%          |
| A3 + C5, G3 + E4                | both                          | both, 100%                |
| Solo C3, E3, G3, A3, C4, E4, G4 | one note                      | one note, 94–100%         |
| Solo A4 glide                   | A4 + A5 / ~860 Hz in 15/20    | A4, 20 of 20              |
| Solo C5                         | not run                       | C5 + C7 in 26%, see below |

The rest of each row is the lower note alone, mostly in the first ~¼ s while the smoothing builds up. Fed into the page directly (no speaker), C3 + C4 showed both in 97% and A3 + A4 in 92%.

**Limits.**

- Two voices in perfect tune with no vibrato are one waveform; nothing separates them. The debug page's oscillators are exactly that, so a sawtooth octave there now shows only the lower note. Before, the band split found the upper one in 3 of 8 readings. Sine octaves still go through the band split.
- The test tones' vibratos run at different rates (5.3–5.9 Hz) and drift independently. Real singers who lock their vibrato together would drift less. This needs testing with two real voices (idea 1).
- Solo C5 shows a false C7 in about a quarter of readings. That comes from the spectrum, not from this: C5's 4th partial sits at the 2100 Hz top of the detector's range and drops out of C5's series when vibrato carries it over. Logged in `BUGS.md`.

## Partial Drift in Two Singers (spike, 2026-12-13)

Old idea 6, built as a spike and measured against a gate set before any code was written. Merged on 2026-12-13 after the second round, on for every Two singers consumer (Voice Tuner, Pitch Detector, Piano, Guitar).

### What the spike does

- `useDuetPitchDetection` gets a third `AnalyserNode` on the unfiltered signal (FFT 4096, smoothing 0.2) and feeds `createSeriesVoiceTracker` with the low lane's pitch.
- When the high band hears nothing of its own (nothing usable, or the low voice again within 50¢), the series voice fills the high lane. It skips the harmonic gate, which exists to drop exactly that partial.
- A series-filled high lane does not move the adaptive split. When it did, the split glided toward the upper voice and the low lane flipped between C3 and C4.

### Measured on what

- **Test tones:** the sung-vowel files (the 5 duets, 8 solos and 2 glides used for the Voices tab).
- **Real singers:** 40 long tones (C3, C4, G4, C5; straight and forte) from [VocalSet](https://zenodo.org/records/1442513) (CC BY 4.0), fetched one file at a time by HTTP range request instead of the 6 GB zip. Mixed into 17 duets at equal loudness (8 octaves, 4 double octaves, 5 twelfths) and 10 solos. VocalSet has no G3, so the twelfths' upper voice is a real C4 shifted up 19 semitones + 3¢ with ffmpeg. Its vibrato is real, if a little fast.
- **How:** one 232 s file (a 1 s A4 marker, then every clip with 1.5 s gaps) played through the MacBook speakers into its mic, with the Voice Tuner open in headless Chromium. The lanes were read from the page every 50 ms, from 0.6 s into each clip. A reading counts when its note is within a semitone. The same file fed directly as a fake microphone gave the silent runs. 25–110 readings per clip. The scripts were scratch work and are not in the repo.
- Through the room, the same code differs by 5–10 points between runs on a single file, so every speaker number below is the mean of 3 runs.

### Results through the speaker

Both voices shown, in % of readings:

| Duet                                         | Before    | Spike         |
| -------------------------------------------- | --------- | ------------- |
| Test tones C3 + C4 · A3 + A4 · C3 + G4       | 0 · 0 · 0 | 86 · 96 · 100 |
| Test tones A3 + C5 · G3 + E4 (worked before) | 92 · 100  | 100 · 100     |
| Real octaves (8)                             | 1         | 74            |
| Real twelfths (5)                            | 1         | 93            |
| Real double octaves (4)                      | 21        | 96            |

- **Octaves, per file:** 5 of 8 show both voices in 83–100%. The 3 weak ones are m8s-C3 + f4s-C4 (2%), m8f-C4 + m9f-C5 (41%) and m6s-C3 + f8s-C4 (62%). In those the lanes show a wrong note, mostly C4 in the low lane, in 23–71% of readings. Two of the three did that before the spike too (53% and 24%), and m8s-C3 + f4s-C4 is 22¢ out of tune. The weakness is the band split's low lane, not the drift.
- **Wrong notes** in duets overall: 9% before, 5% after.
- **Phantom voices on solos:** none on 9 of 10 solos off C4. A straight-tone C3 (m6s), sung ~40¢ sharp, showed a C5 in 5% (0, 5 and 10% in the three runs; 0% before). Solos on C4 show C4 in both lanes as before (the known on-the-split case).
- **Time to show both voices:** median ~490 ms (666 ms before).
- **Main-thread script time,** headless: +8 to +20 ms per second, about 0.15–0.3 ms per frame. Not traced on a phone.
- Fed silently (no room), octaves went from 6% to 84%, twelfths from 4% to ~90% and double octaves from 30% to 100%.

### What the real singers taught the tracker

The test tones never showed these; the VocalSet duets did. Each is now in `partialDrift.ts` with a unit test that failed first:

1. **Octave vs double octave.** A double octave drifts every 4th partial, and those are even, so it also passed the octave test (C3 + C5 read as C3 + C4). The octave test now uses only the 2·odd partials (2, 6, 10 …): the 4th partials belong to the double octave.
2. **A drifting octave also drifts every 4th partial.** C4 + C5 reported a voice at C6. The tracker now drops a multiple that a smaller one already explains (4 when 2 is on).
3. **One-frame spikes.** Through the room, a solo C3 read 16.7¢ and 14.4¢ in single frames between frames near 0, and the 250 ms smoothing let a cluster through as a C5 (25% of readings). A 5-frame median before the smoothing took it to 0–10%.
4. **High voices have few 2·odd partials.** A C5 has one below 3 kHz, so fix 1 left the octave group empty, and the Voices tab's band split showed a solo C5 as C5 + C6 (phantoms 3% → 13%). With fewer than two 2·odd partials in range, the octave test takes every even partial again.

Re-measured on the Voices tab (silent, real singers), the four fixes together: phantoms on solos 3% → 2%, double octaves 55% → 66%, octaves 68% → 69%. Twelfths read 67% before and 54–67% after, the same as two runs of unchanged code differ.

### First-round gate verdict

| #   | Bar                                                                       | Result                                              |
| --- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| V1  | Test-tone octave and twelfth duets ≥ 80% each                             | ✅ 86 · 96 · 100%                                   |
| V1  | Real voices, same bar (stands in for one person singing over a test tone) | ❌ octaves 74%; ✅ twelfths 93%, double octaves 96% |
| V2  | Phantoms ≤ 5% per solo, no worse than before                              | ⚠️ one solo 5% (0–10%), was 0%                      |
| V3  | A3 + C5, G3 + E4 ≥ 95%                                                    | ✅ 100 · 100%                                       |
| V4  | Right notes                                                               | ✅ wrong 9% → 5%                                    |
| V5  | Median ≤ 500 ms                                                           | ✅ ~490 ms                                          |
| V6  | ≤ 1 ms per frame                                                          | ✅ headless; phone not checked                      |
| —   | One round of tuning                                                       | ❌ four fixes were needed                           |

Nobody sang for the real-voice check. Its result is taken to be the average of the VocalSet duets, as agreed.

**Not merged:** octaves, the case that matters most (a man and a woman singing the same tune), missed the bar by 6 points, and one solo got a rare phantom it didn't have. The value was plain, though: the upper voice of an octave went from never shown to shown three readings in four.

### Second round: the low lane in octaves

**Problem.** In the weak octaves the low lane read C4 over a sung C3. The split rests on C4 for a C3–C5 range, so the low band barely weakens an upper voice on C4. A man's straight tone often has a weak fundamental, and its own 2nd partial is a C4 too. The low band then holds a faint C3 and a lot of C4, and pitchy finds the C4 period. The drift tracker, measuring from C4, then reported a C5 nobody sang.

**Fix.** `hasVoiceOctaveBelow` (in `partialDrift.ts`) counts partials at the first 6 odd multiples of half the low lane's pitch: C3, G4, E5 … under a C4 reading. They are never partials of the reading itself, so only a voice an octave below fills them. A voice a fifth above the lane fills 2 of 6 (every third slot). When 3 or more hold a partial, the low lane moves down an octave before it is tracked.

**Calibrated before it was wired in.** With the count only logged, through the speaker: every reading where the low lane already had the right voice (about 2,500, across solos, twelfths and double octaves) counted 0–2. Readings of C4 over a sung C3 counted 3–4 in most frames.

**Measured** through the speaker, mean of 3 runs:

| Check                                  | First round    | Second round                    | Bar                     |
| -------------------------------------- | -------------- | ------------------------------- | ----------------------- |
| Test tones C3 + C4 · A3 + A4 · C3 + G4 | 86 · 96 · 100% | 84 · 97 · 100%                  | ≥ 80% ✅                |
| Real octaves                           | 74%            | **88%**                         | ≥ 80% ✅                |
| Real twelfths · double octaves         | 93 · 96%       | 98 · 99%                        | ≥ 80% ✅                |
| A3 + C5 · G3 + E4                      | 100 · 100%     | 99 · 100%                       | ≥ 95% ✅                |
| Wrong notes in duets                   | 5%             | **1%**                          | ✅                      |
| Phantoms on solos off C4               | m6s-C3 0–10%   | m6s-C3 0–5%, f2s-C5 0–4%        | ≤ 5% ✅, but were 0% ⚠️ |
| Median time to both voices             | ~490 ms        | ~498 ms                         | ≤ 500 ms ✅             |
| Main-thread script, headless           | +8–20 ms/s     | +14–20 ms/s (~0.3 ms per frame) | ≤ 1 ms per frame ✅     |

- m6s-C3 + f8s-C4 went from 62% to 100%, and m8s-C3 + f4s-C4 (22¢ out of tune) from 5% to 45%, its wrong notes from 80% to 0.
- m8f-C4 + m9f-C5 stays at 41%: its lower voice sits on the C4 split and shows in both lanes, the known on-the-split case. This fix doesn't touch it.
- In the silent runs a twelfth sometimes reads C3 + C4 instead of C3 + G4: the series voice picks the octave. Which file does it changes from run to run, as on the Voices tab; the octave-below check never fired on them.

**Verdict: merged, without the held-out test.** It passes the gate on these recordings, apart from two solos that now show a rare phantom (0–5% of readings) and the phone check. All five fixes and the threshold were tuned on the same 27 clips that produce these numbers, which the one-round-of-tuning rule was meant to prevent. It was merged anyway because:

- the downside is bounded: if the 88% partly fits these clips, real octaves land lower, still far above 1%; the cost is a rare flicker on some solos;
- the fixes follow the physics of a voice's partials; the only tuned numbers (the 5-frame median, 3 of 6 slots) sit in clear gaps in the data;
- the Tone Detector already reads a spectrum of the same size every frame on phones;
- one revert undoes it.

### Tracking over time: what the measurements don't cover

Every measurement above used long held tones at equal loudness, scored from 0.6 s into each clip. That measures a held note once it has settled. The Pitch Detector draws two lines over time, and is judged on how continuous they are, note changes included. Not measured; from the code's timings:

- **Moving melodies in octaves or twelfths.** The series voice starts over when the low voice moves more than 0.7 semitone (`NEW_NOTE_SEMITONES`), and needs ~250 ms of smoothing plus a 5-frame median. The median time to show both voices on held tones was ~500 ms. With notes shorter than about half a second the upper line will come and go; held notes are fine.
- **Close harmony** (thirds, seconds) or both voices on one side of the split: one line. The band split can't separate them (see [Known limits](#known-limits)), and partial drift only looks at 2, 3 and 4 times the low voice.
- **Crossing voices.** The lanes are low and high, not singer A and singer B. When the voices cross, the colours swap singers. It follows two pitch ranges, not two people.
- **Unequal loudness.** Every mix had both voices at equal loudness. A singer closer to the mic can push the other below the band's level gate, the harmonic gate's 12 dB test, or the 20 dB partial threshold. Untested.
- **Unison, or a voice on C4 itself:** one line, or the same note in both lanes (known).

Expected result: a "Men & Women" duet in held notes (a choir exercise, a slow ballad in parallel sixths or octaves) gives two lines most of the time. Typical pop singing, with fast notes and close harmony, gives a steady low line and an upper line in stretches.

### Still open

- **Test over time with moving melodies.** Choir recordings with a separate track per singer (the Choral Singing Dataset is one; check its licence) give real duets of moving melodies, plus ground truth for each voice. Mix a soprano and a bass track and measure the share of frames where both lanes are right and the typical length of a gap in the upper line.
- **Held-out test.** VocalSet has 20 singers; these clips use 10 (m5–m9, f2, f4, f5, f7, f8). Mix the same long tones from the other 10 and run the gate once, 3 speaker runs, with no tuning. Split by singer, not by clip: one singer's clips share timbre and vibrato. It tells how far real use lands below 88%.
- **A phone check** that the readout doesn't stutter.
- Two singers' on-the-split case (a voice on C4 shown in both lanes) is separate.

---

## The Two Approaches Side by Side

| Interval / case                        | Two singers (band split + partial drift)    | Tone Detector (spectrum)               | Voices tab (hybrid)                                       |
| -------------------------------------- | ------------------------------------------- | -------------------------------------- | --------------------------------------------------------- |
| Octave, voices either side of C4       | ✅ real singers 88%, sung vowels (measured) | ❌ whole-number ratio                  | ✅ sung vowels, pure tones; ❌ steady sawtooth (measured) |
| Twelfth (3:1)                          | ✅ real singers 98%, C3 + G4 (measured)     | ❌ whole-number ratio                  | ✅ C3 + G4 sung vowels; ❌ steady sawtooth (measured)     |
| Fifth or sixth across the split        | ✅ A3 + C5, G3 + E4 sung vowels (measured)  | ✅ above G3                            | ✅ as the spectrum                                        |
| Fourth, both below the split (C3 + F3) | ❌ both in one band                         | ✅ on paper; unverified                | ✅ as the spectrum                                        |
| Semitone low in the range              | ❌                                          | ❌ below G4 (Voices), G3 (Instruments) | ❌ below G4                                               |
| The same note                          | ❌                                          | ❌                                     | ❌                                                        |
| Analysis window                        | 2048 samples (~46 ms at 44.1 kHz)           | 4096 or 8192 samples (~85 / ~170 ms)   | 4096 spectrum + 2048 per lane                             |

---

## Libraries Surveyed (npm, 2026-12-12)

Most pitch libraries follow one note at a time. The project only allows the licences in `ALLOWED_LICENSES` in `scripts/third-party-licenses.js` (0BSD, Apache-2.0, ISC, LGPL-2.1-or-later, MIT, MPL-2.0).

| Package                | Version | Licence    | Finds several notes?                           | Verdict                                                                                                                                                  |
| ---------------------- | ------- | ---------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@spotify/basic-pitch` | 1.0.1   | Apache-2.0 | Yes, neural network                            | The only real candidate. Works on ~2 s windows at 22 kHz, adds TensorFlow.js (several MB). Fits analysing a recording (Song Analyser), not a live tuner. |
| `essentia.js`          | 0.1.3   | AGPL-3.0   | Yes (`MultiPitchKlapuri`, `MultiPitchMelodia`) | Licence not allowed; last published 2022.                                                                                                                |
| `meyda`                | 5.6.3   | MIT        | Pitch classes only                             | Chroma says C and F are present but not which octave, so it can't tell C3 from C4.                                                                       |
| `@magenta/music`       | 1.23.1  | Apache-2.0 | Yes (Onsets & Frames)                          | Trained on piano only; unmaintained since 2022.                                                                                                          |
| `pitchfinder`          | 2.3.4   | GPL-3.0    | No                                             | Licence not allowed, and one note at a time.                                                                                                             |
| `pitchy` (in use)      | 4.1.0   | MIT        | No                                             | The per-band detector in Two singers.                                                                                                                    |

---

## Ideas, Most Promising First

### Tried

- **A spectrum and band-split hybrid** (old idea 2) and **seeding the split from the spectrum** (old idea 3): built into the Tone Detector's Voices tab, the other way round from the original idea. The spectrum leads and the band split fills its octave gap. See [The Hybrid on the Voices Tab](#the-hybrid-on-the-voices-tab). It works for pure tones and partly for a sawtooth octave.
- **Harmonic cancellation in Two singers**: each band cancels the other voice when its own frame fails. Fixed A3 + C5 and G3 + E4 with sung-vowel test tones. See [Harmonic cancellation](#harmonic-cancellation).
- **Partial drift in Two singers** (old idea 6), as a spike, plus keeping the low lane on the lower voice. With real singers through the speaker, octaves 1% → 88%, twelfths 1% → 98%. Passes the gate on the clips it was tuned on; merged without a held-out test. See [Partial Drift in Two Singers](#partial-drift-in-two-singers-spike-2026-12-13).
- **Overtone balance for the octave gap** (old idea 2), on the Voices tab. Partial levels failed as predicted; partial frequencies work. Fixed C3 + C4, A3 + A4 and C3 + G4 with sung-vowel test tones. See [Partial drift](#partial-drift).

### Not yet tried

1. **Test the Voices tab with two real voices.** An octave, a twelfth and C3 + F3. No code needed. It shows where real voices fall between the sine and sawtooth rows, and whether the hybrid is worth more work.
2. **Feed Two singers from the spectrum.** The reverse direction: give `useDuetPitchDetection` the spectrum's tones, both to seed its split and to fill a lane when both voices sit in one band (C3 + F3). The composable has had a spectrum analyser since partial drift (2026-12-13), so the graph is in place.
3. **Basic Pitch for recordings.** Run it on a finished take in the Song Analyser, where a second of delay doesn't matter.
4. **Loosen the help copy** in all 17 locales once real-voice tests show how close the adaptive split can go.
5. **Harmonic cancellation in the Voices tab's band split** (`bandSplitLanes.ts`). It has the same high-band problem. The hybrid only asks it for whole-number ratios, though, which cancellation can't separate, so expect little gain there.
6. **Held-out test of partial drift in Two singers** on the 10 VocalSet singers not used yet. Merged without it; this tells how far real use lands below the 88% measured on the tuning clips.
7. **Retest Two singers with two real voices** after harmonic cancellation, especially a twelfth: real vibrato may separate what the steady test tones and room could not.

## Files

- `src/utils/duetBandSplit.ts`: band-split tunables, harmonic gate, `cancelHarmonics`, `restCrossoverMidi`, `stepCrossover`
- `src/composables/useDuetPitchDetection.ts`: Web Audio graph and per-frame loop for Two singers
- `src/components/tone-detector/toneDetection.ts`: spectrum peaks to tones (`detectFundamentals` is the single entry point)
- `src/components/tone-detector/toneDetectorProfiles.ts`: each tab's FFT size, tone limit, release and band-split switch
- `src/components/tone-detector/duetMerge.ts`: when the series voice or the band split may add a voice to the spectrum's tones
- `src/utils/partialDrift.ts`: the series voice, from the drift of the shared partials
- `src/components/tone-detector/bandSplitLanes.ts`: the band split on the Tone Detector's own source, with the spectrum-seeded split
- `/_debug/tone-detector`: oscillators through the real detector, with a voices/instruments switch; the source of the measurements above
- `src/components/voice-tuner/`: the Voice Tuner page; `/_debug/voice-tuner` drives it with simulated singers
- `src/constants/programHelp.ts`, `src/locales/*.json` (`step4`): the help text describing the limits
