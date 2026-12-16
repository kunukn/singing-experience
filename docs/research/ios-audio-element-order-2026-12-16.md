# A Routed `<audio>` Element Plays Out of Order on iOS

## Executive Summary

In Safari on iOS, an `<audio>` element connected to Web Audio with `createMediaElementSource` can play the wrong part of its file after a replay or a jump. About a second of old sound from the end comes first, then the start. Everything after runs late, and the last moments are cut off. The element's own `currentTime` shows nothing wrong.

Takes are routed through Web Audio because iOS ignores an element's own volume, so the Sound volume setting can't reach them any other way. The fix is to play takes from memory with an `AudioBufferSourceNode`, which starts at the exact sample asked for.

Found and fixed on 2026-12-16, in Voice Effects. The Song Analyser shares the player.

---

## Symptom

- A 5-second take is heard from 3 to 5 seconds, then from 0 to 3.
- The pause icon shows while nothing plays.
- The player flickers at every changed effect.

## Cause

A test file whose pitch rose every half second, with an analyser after the element, showed what was heard beside what the element reported (iOS 27.2 simulator):

```
play() after the end     ← no new file, nothing rendering
currentTime 0.1   heard 4.0 s
currentTime 0.4   heard 4.5 s
currentTime 0.7   heard silence
currentTime 1.1   heard 0.0 s
currentTime 4.5   heard 3.5 s
ended             ← the last half second never heard
```

A file played for the first time was in order. Only a replay went wrong in this test. Leftover sound in WebKit's buffer between the element and Web Audio fits what was heard, but that is a guess from the outside.

The other two symptoms come from giving the element a new `src` for each rendered effect. It reloads, and if it was playing it stops without a `pause` event.

## The Fix

[useTakePlayback.ts](../../src/components/song-analyser/useTakePlayback.ts) decodes the take and plays it with a new `AudioBufferSourceNode` for each start. [TakePlayer.vue](../../src/components/song-analyser/TakePlayer.vue) draws the controls.

- A new version of the take carries on at the same moment, so nothing reloads.
- Play pressed while a version is being made waits for it.

### What it costs

- No AirPlay button or "⋯" menu in the player. Sound can still be sent to a speaker from Control Centre.
- The whole take is held in memory: about 12 MB a minute in mono, 23 MB in stereo.

### Rejected

- **Blocking Play until the effect is ready.** The order also goes wrong with nothing rendering.
- **Leaving the element out of Web Audio on iOS.** The Sound volume setting would stop reaching takes there.
- **A setting to pick the native player.** It would bring the bug back, with two players to look after.

## Testing

- **Unit test:** `useTakePlayback.test.ts` checks which version starts, and from where, against a fake audio clock.
- **Real check:** the iPhone simulator, listening with an analyser at the output. Trusting `currentTime` would have missed the bug. A context only starts from a real tap, so a scripted `click()` on a fresh player waits forever.
