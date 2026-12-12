# Detecting Two Voices at Once: Two Singers and the Tone Detector

## Executive Summary

The app has two unrelated ways to hear more than one note in a single microphone signal, and each fails where the other works:

- **Two singers** (the duet mode of the Voice Tuner, Pitch Detector, Piano and Guitar) splits the signal into a low and a high frequency band and runs a one-note detector (pitchy) on each. It separates voices that sit on **opposite sides of the split**, even a twelfth apart, but not two voices on the same side, such as C3 + F3.
- **The Tone Detector** finds peaks in an FFT spectrum and groups them into harmonic series. It separates **close intervals** wherever they sit, but not notes at an exact whole-number ratio (octave, twelfth, double octave). The upper note adds no peak the lower one doesn't already explain.

On 2026-12-12 the Two singers split was made adaptive: it now moves to halfway between the two voices it hears (commit `ac375136`). The Voice Tuner's readout was also made to fit a phone in landscape (commit `d548641f`).

The most promising next step is to let Two singers fall back to the Tone Detector's spectrum code when both voices sit on the same side of the split. Nobody has tested whether that works with real voices.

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
- **Help copy**: step 4 of the Voice Tuner and Pitch Detector help ("one voice below C4, the other above … about an octave apart") is still correct advice but now stricter than the code needs. It was left unchanged on purpose: rewording it means 17 locales.

---

## The Tone Detector: Spectrum Peaks

Code: `src/components/tone-detector/toneDetection.ts` (pure) and `useMultiToneDetection.ts` (Web Audio). The file's header comment states both limits below. It is the primary source; this section summarises it.

### How it works

An `AnalyserNode` (fftSize 4096, smoothing 0.2) gives a magnitude spectrum. The code picks out prominent peaks, then scores candidate fundamentals by how many of up to 16 harmonics land on a peak (±50¢). It keeps up to 8 tones in the range C2 to C7 (65–2100 Hz).

### Known limits

1. **Frequency resolution.** At 48 kHz one FFT bin is about 11.7 Hz, and two partials need about two bins between them. Semitones only separate above about G4, and whole tones above about G3.
2. **Whole-number ratios.** C4 + C5 reports C4 alone, and C3 + G4 (a twelfth) reports C3 alone (both measured; noted in the code). The upper note's partials are all already in the lower note's harmonic series.

### C3 + F3 should work on paper

C3 is 130.8 Hz and F3 is 174.6 Hz: 44 Hz apart, about 3.7 bins, above the two-bin minimum. A fourth (4:3) is not a whole-number ratio, so limit 2 doesn't apply either. Their partials coincide only at every 4th harmonic of C3 (every 3rd of F3), starting at C5. **Not yet tried with two real voices.** Vibrato and the shape of a voice's spectrum may blur the peaks more than an instrument's would.

---

## The Two Approaches Side by Side

| Interval / case                        | Two singers (band split)                      | Tone Detector (spectrum)        |
| -------------------------------------- | --------------------------------------------- | ------------------------------- |
| Octave, voices either side of C4       | ✅ the case it was built for                  | ❌ whole-number ratio           |
| Twelfth (3:1)                          | ✅                                            | ❌ whole-number ratio           |
| Fifth, e.g. C4 + G4                    | ⚠️ better with the adaptive split; unverified | ✅ above G3                     |
| Fourth, both below the split (C3 + F3) | ❌ both in one band                           | ✅ on paper; unverified         |
| Semitone low in the range              | ❌                                            | ❌ below G4 resolution          |
| The same note                          | ❌                                            | ❌                              |
| Analysis window                        | 2048 samples (~46 ms at 44.1 kHz)             | 4096 samples (~85 ms at 48 kHz) |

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

## Ideas Not Yet Tried, Most Promising First

1. **Try C3 + F3 in the Tone Detector with two real voices.** No code needed. If it works, idea 2 is worth doing.
2. **A spectrum fallback for Two singers.** When the band split hears only one voice but the spectrum finds two harmonic series, assign the lower one to the low lane and the higher one to the high lane. Keep the band split for wide intervals, where the spectrum code fails.
3. **Seed the adaptive split from the spectrum.** Use the Tone Detector's two strongest fundamentals to place the crossover before both lanes lock on. This removes the "the split moves only once both lanes hear a voice" limit.
4. **Basic Pitch for recordings.** Run it on a finished take in the Song Analyser, where a second of delay doesn't matter.
5. **Loosen the help copy** in all 17 locales once real-voice tests show how close the adaptive split can go.

## Files

- `src/utils/duetBandSplit.ts`: band-split tunables, harmonic gate, `restCrossoverMidi`, `stepCrossover`
- `src/composables/useDuetPitchDetection.ts`: Web Audio graph and per-frame loop for Two singers
- `src/components/tone-detector/toneDetection.ts`: spectrum peaks to tones
- `src/components/voice-tuner/`: the Voice Tuner page; `/_debug/voice-tuner` drives it with simulated singers
- `src/constants/programHelp.ts`, `src/locales/*.json` (`step4`): the help text describing the limits
