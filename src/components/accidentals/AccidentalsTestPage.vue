<script setup lang="ts">
import NoteDisplay from '@/components/pitch-detector/NoteDisplay.vue'
import type { NoteInfo } from '@/utils/noteUtils'

/*
 * The Accidentals font (src/assets/fonts/accidentals.woff2) beside whatever
 * this device's system font draws for ♯ ♭ ♮. Open it on Android and on an
 * iPhone: the left column must match on both, the right one shows what the
 * font replaces (on Android, Noto Music's sharp hanging below the baseline).
 */

const SAMPLE = 'A♯3 B♭ G♮'

/* Tailwind's default stack without Accidentals: the system's own glyphs */
const SYSTEM_FONT = 'ui-sans-serif, system-ui, sans-serif'

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900]

/* The readout the Voice Tuner and Pitch Detector show, in tune. It spells
 * every note with a sharp; G♯4 is its tallest note. */
const READOUT_NOTES: NoteInfo[] = [
  { note: 'A#', octave: 3, cents: 0, midiNote: 58, frequency: 233.08 },
  { note: 'G#', octave: 4, cents: 0, midiNote: 68, frequency: 415.3 },
]
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
    <h1 class="text-2xl font-semibold">Accidentals (Test)</h1>
    <p class="text-sm text-(--p-text-muted-color)">
      ♯ ♭ ♮ come from our own font, built by
      <code>scripts/build-accidentals-font.py</code>, so every device draws them
      alike. The system column shows what each device would draw without it.
    </p>

    <section class="flex flex-col gap-2">
      <h2 class="font-semibold">Weights</h2>
      <table class="w-full text-start">
        <thead class="text-xs text-(--p-text-muted-color)">
          <tr>
            <th class="pe-4 text-start font-normal">Weight</th>
            <th class="pe-4 text-start font-normal">Accidentals</th>
            <th class="text-start font-normal">System font</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="weight in WEIGHTS"
            :key="weight"
            class="text-2xl"
            :style="{ fontWeight: weight }"
            :data-weight="weight"
          >
            <td class="pe-4 text-xs text-(--p-text-muted-color) tabular-nums">
              {{ weight }}
            </td>
            <td class="pe-4 whitespace-nowrap">{{ SAMPLE }}</td>
            <td class="whitespace-nowrap" :style="{ fontFamily: SYSTEM_FONT }">
              {{ SAMPLE }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-semibold">Note readout</h2>
      <p class="text-xs text-(--p-text-muted-color)">
        NoteDisplay at full size and compact (two singers).
      </p>
      <div class="flex flex-wrap items-center gap-6">
        <template v-for="isCompact in [false, true]" :key="String(isCompact)">
          <NoteDisplay
            v-for="noteInfo in READOUT_NOTES"
            :key="noteInfo.midiNote"
            :noteInfo="noteInfo"
            :isClean="true"
            :isCompact="isCompact"
          />
        </template>
      </div>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="font-semibold">Small text</h2>
      <p class="text-xs text-(--p-text-muted-color)">
        Labels and pickers. The last line is monospace, which the font doesn't
        cover: canvas labels and the warm-up readouts still use the system's
        glyphs.
      </p>
      <p class="text-xs text-(--p-text-muted-color)">Sharp ♯ · ♭ Flat</p>
      <p class="text-sm">C♯ / D♭ · F♯ / G♭ · A♯ / B♭</p>
      <p class="font-mono text-sm">C♯4 D♭4 E♮4</p>
    </section>
  </div>
</template>
