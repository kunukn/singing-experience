# Stopping Sound Without a Click

## Executive Summary

Stopping a sound that is still playing, by disposing a synth, stopping an oscillator or setting its volume to silence, can make a short, high "tick" or "spark". It is not the speakers and not a glitch in the browser. When the level drops from a sounding note straight to zero, the waveform has a step in it, and a step contains every frequency at once.

The fix is to fade the level to zero over a few milliseconds and stop or dispose the sound only after the fade has finished. 15–20 ms is too short to hear as a fade but long enough to smooth the step.

There is one trap specific to Tone.js. `Tone.now()` is the time used for scheduling, and it runs 100 ms (`lookAhead`) ahead of the audio you hear. A fade scheduled on `now()` starts 100 ms after Stop, so anything disposed sooner than that is still cut at full level. Anything that reacts to a press must use `Tone.immediate()`, which is the time you hear.

Found and fixed on 2026-12-09, starting from a Sing the Keys ♪ preview with the Organ sound.

---

## Symptom

- On Stop, the sound ends at once, but with a short high tick.
- It depends on timing. Stopping while a note is fading out is almost silent. Stopping right as a note starts gives the loudest tick.
- It is loudest with Organ, which holds full level until it is cut (`sustain: 1.0`, a harmonic-rich custom waveform). Sounds that are already fading when cut, such as Keyboard and Bell, tick more quietly.
- A song that finishes on its own does not tick: each note ends with its envelope's normal release.

## Cause

`cancelScheduled()` in [toneEngine.ts](../../src/composables/toneEngine.ts) has to silence notes that are already queued for later. `releaseAll()` only releases notes that are sounding, and queued attacks still fire, so it disposes the synths instead. Disposing disconnects a sounding voice mid-waveform, which makes the step.

The first fix faded the volume and disposed 40 ms later, and the tick only got quieter. The fade had been scheduled on `toneModule.now()`, so it would have started 100 ms after Stop, after the dispose had already cut the voice. Stopping during a release sounded fine only because the level was already low there. Moving the fade to `toneModule.immediate()` removed the tick.

## The Fix

`fadeOutAndDispose()` in [audioStopFade.ts](../../src/composables/audioStopFade.ts), used by `cancelScheduled()`, the harmony pool and the samplers:

1. On `immediate()`, cancel any scheduled volume changes and ramp the volume to `-Infinity` (gain 0) over `CANCEL_FADE_S` (15 ms). Use `linearRampTo`: `rampTo` ramps a decibel value exponentially, and that never reaches zero.
2. Dispose the synths after `CANCEL_DISPOSE_DELAY_MS` (40 ms), together with the nodes only they feed (their bus compressors).
3. Drop the references at once, so a new run builds fresh synths and never meets one that is still fading.

Plain Web Audio follows the same pattern. [usePitchReplay.ts](../../src/components/pitch-detector/usePitchReplay.ts) holds the gain at its current level, ramps it to 0, calls `oscillator.stop(now + fade)`, and disconnects the nodes on `ended`.

## Programs

| Program                                                                               | How it stops                      | Status                     |
| ------------------------------------------------------------------------------------- | --------------------------------- | -------------------------- |
| Sing the Keys, Grace Kelly, Do-Re-Mi, Notes, Circle of Fifths, Melody Writer, Tuner ♪ | `cancelScheduled()`               | Fixed                      |
| Grace Kelly harmony                                                                   | `disposeHarmonyVoices()`          | Fixed                      |
| Pitch Detector replay                                                                 | `stopReplay()`, raw oscillators   | Fixed                      |
| Tuner guitar and ukulele, Guitar fretboard                                            | sample bank `stop()`              | Fixed, see below           |
| Piano, Tuner single notes                                                             | `releaseAll()` → envelope release | No tick: release is smooth |
| Tone Detector simulation                                                              | oscillators to an analyser only   | Not audible                |
| Song Analyser playback                                                                | `<audio>` pause                   | Handled by the browser     |

### The guitar and ukulele samplers

`stop()` in [useGuitarSampler.ts](../../src/composables/useGuitarSampler.ts) and [useUkuleleSampler.ts](../../src/components/ukulele/useUkuleleSampler.ts) used to set `sampler.volume.value = -Infinity`. That had two faults. `.value =` is scheduled on `now()`, so the string rang for another 100 ms and was then cut. And the strings were only silenced, not stopped: `play()` turned the volume back up, so a tail that was still ringing, or a tuning-preview string queued for later, came back.

`Sampler.releaseAll()` does not fix this. It ends each string with the sampler's own `release` (1.5 s), and it does not cancel queued strings.

The fix is the same as for the synths: throw the sampler away. [sampleBank.ts](../../src/composables/sampleBank.ts) fetches and decodes the samples once into a `ToneAudioBuffers`. Each `Sampler` is built from those buffers, so building one is cheap and needs no refetch. `stop()` fades the sampler out and disposes it, and the next note builds a fresh one. A Sampler wraps each buffer in its own `ToneAudioBuffer`, so disposing it leaves the shared buffers intact.

## Rules of Thumb

- Never drop a sounding voice to zero in one step. Fade it first, then stop or dispose it after the fade.
- React to a press on `Tone.immediate()` (or `AudioContext.currentTime`). Schedule notes on `Tone.now()`.
- In Tone.js, `param.value = x` is scheduled on `now()`, so it is neither instant nor smooth. Use `cancelScheduledValues` + `linearRampTo` on `immediate()`.
- Disposing a node does not dispose what it is connected to. Dispose a synth's bus compressor with it.
- Disposing a synth is the only reliable way to cancel its queued attacks in Tone.js. `releaseAll()` does not.
