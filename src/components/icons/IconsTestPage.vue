<script setup lang="ts">
import type { Component } from 'vue'
import type { ToneMode } from '@/composables/toneEngine'
import RecommendedStar from '@/components/generic/RecommendedStar.vue'
import { FOCUS_LEVEL_RULES } from '@/components/pitch-detector/focusLevel'
import FocusLevelIcon from '@/components/pitch-detector/FocusLevelIcon.vue'
import { programControls } from '@/constants/programControls'
import { games, programs, tools } from '@/constants/programs'
import type { ProgramIconHue } from './program/programIconHue'
import ArrowUpIcon from './ArrowUpIcon.vue'
import ArrowUpRightIcon from './ArrowUpRightIcon.vue'
import BackIcon from './BackIcon.vue'
import BrandMarkIcon from './BrandMarkIcon.vue'
import ClefIcon from './ClefIcon.vue'
import GitHubIcon from './GitHubIcon.vue'
import InstrumentIcon from './InstrumentIcon.vue'
import NoteIcon from './NoteIcon.vue'
import PointingHandIcon from './PointingHandIcon.vue'
import VolumeIcon from './VolumeIcon.vue'
import ToneModeIcon from './tone/ToneModeIcon.vue'
import VoiceTierIcon from './voice-tier/VoiceTierIcon.vue'
import { readmeIcons } from './readme/readmeIcons'
import { TONE_MODE_ICONS } from './tone/toneModeIcons'

/*
 * Every icon in the app on one page, in light and dark side by side. The
 * lists come from the same sources the app reads (programs.ts,
 * programControls, the tone and focus-level tables), so a new icon shows up
 * here by itself.
 */

const { t } = useI18n()

/* An SVG component with its props, or a PrimeIcon class drawn as an <i> */
type IconItem = { key: string; name: string } & (
  | { component: Component; props?: Record<string, unknown> }
  | { primeIcon: string }
)

type IconSection = { title: string; note: string; items: IconItem[] }

/* The hue for each mic permission state (useBrandMarkHue) */
const BRAND_HUES: { hue: ProgramIconHue; state: string }[] = [
  { hue: 'surface', state: 'Mic not asked' },
  { hue: 'green', state: 'Mic allowed' },
  { hue: 'red', state: 'Mic blocked' },
]

const sections = computed<IconSection[]>(() => [
  {
    title: 'Brand mark',
    note: 'BrandMarkIcon. Its hue shows the mic permission.',
    items: BRAND_HUES.map(({ hue, state }) => ({
      key: hue,
      name: state,
      component: BrandMarkIcon,
      props: { hue },
    })),
  },
  {
    title: 'Programs',
    note: 'One tile per program card (programs.ts).',
    items: [...programs, ...tools, ...games].map((program) => ({
      key: program.key,
      name: t(`home.programs.${program.key}.name`),
      component: program.icon,
    })),
  },
  {
    title: 'README',
    note: 'Section and troubleshooting headings (readmeIcons.ts), exported to docs/icons.',
    items: readmeIcons.map(({ slug, name, icon }) => ({
      key: `readme-${slug}`,
      name,
      component: icon,
    })),
  },
  {
    title: 'Voice tiers',
    note: 'VoiceTierIcon: the group headings in the start tone and song range lists.',
    items: (['high', 'mid', 'low'] as const).map((tier) => ({
      key: `tier-${tier}`,
      name: t(`doReMi.voiceTier.${tier}`),
      component: VoiceTierIcon,
      props: { tier },
    })),
  },
  {
    title: 'Instruments',
    note: 'InstrumentIcon: the Tuner tabs.',
    items: (['guitar', 'ukulele'] as const).map((instrument) => ({
      key: `instrument-${instrument}`,
      name: t(`tuner.${instrument}`),
      component: InstrumentIcon,
      props: { instrument },
    })),
  },
  {
    title: 'Focus levels',
    note: 'FocusLevelIcon: the Pitch Detector ladder and Song Analyser rating.',
    items: FOCUS_LEVEL_RULES.toReversed().map(({ level }) => ({
      key: level,
      name: t(`pitchDetector.focus.levels.${level}`),
      component: FocusLevelIcon,
      props: { level },
    })),
  },
  {
    title: 'Tone sounds',
    note: 'ToneModeIcon: the Tone sound select.',
    items: (Object.keys(TONE_MODE_ICONS) as ToneMode[]).map((mode) => ({
      key: mode,
      /* Same label as ToneModeSelect, which has no key of its own for it */
      name:
        mode === 'tuning2' ? `${t('sounds.tuning')} 2` : t(`sounds.${mode}`),
      component: ToneModeIcon,
      props: { mode },
    })),
  },
  {
    title: 'Toggles',
    note: 'PrimeIcons, one per toggle (programControls). No two share one.',
    items: Object.entries(programControls).map(([key, control]) => ({
      key,
      name: t(control.labelKey),
      primeIcon: control.icon,
    })),
  },
  {
    title: 'Other',
    note: 'Single-purpose icons.',
    items: [
      {
        key: 'note',
        name: 'NoteIcon · Listen',
        component: NoteIcon,
      },
      {
        key: 'pointingHand',
        name: 'PointingHandIcon · Tap a key',
        component: PointingHandIcon,
      },
      {
        key: 'volumeLoud',
        name: 'VolumeIcon · Sound volume, top half',
        component: VolumeIcon,
      },
      {
        key: 'volumeQuiet',
        name: 'VolumeIcon · Sound volume, bottom half',
        component: VolumeIcon,
        props: { waves: 1 },
      },
      {
        key: 'volumeSilent',
        name: 'VolumeIcon · Sound volume, 0%',
        component: VolumeIcon,
        props: { waves: 0 },
      },
      {
        key: 'treble',
        name: 'ClefIcon · treble',
        component: ClefIcon,
        props: { clef: 'treble' },
      },
      {
        key: 'bass',
        name: 'ClefIcon · bass',
        component: ClefIcon,
        props: { clef: 'bass' },
      },
      {
        key: 'recommended',
        name: 'RecommendedStar',
        component: RecommendedStar,
      },
      {
        key: 'clock',
        name: 'Game clock',
        primeIcon: 'pi pi-clock',
      },
      {
        key: 'back',
        name: 'BackIcon',
        component: BackIcon,
      },
      {
        key: 'arrowUp',
        name: 'ArrowUpIcon',
        component: ArrowUpIcon,
      },
      {
        key: 'arrowUpRight',
        name: 'ArrowUpRightIcon · Circle guide note',
        component: ArrowUpRightIcon,
      },
      {
        key: 'github',
        name: 'GitHubIcon',
        component: GitHubIcon,
        props: { size: 40 },
      },
    ],
  },
])

const iconCount = computed(() =>
  sections.value.reduce((count, section) => count + section.items.length, 0),
)
</script>

<template>
  <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4">
    <h1 class="text-2xl font-semibold">Icons (Test)</h1>
    <p class="text-sm text-(--p-text-muted-color)">
      {{ iconCount }} icons, light and dark. Large size beside the small one
      used in rows and selects.
    </p>

    <div class="grid gap-4 lg:grid-cols-2">
      <!-- The same set twice: the second panel forces PrimeVue's dark tokens -->
      <div
        v-for="mode in ['light', 'dark']"
        :key="mode"
        :class="{ 'p-dark': mode === 'dark' }"
        class="flex flex-col gap-6 rounded-xl bg-(--p-content-background) p-4 text-(--p-text-color)"
        :data-mode="mode"
      >
        <section
          v-for="section in sections"
          :key="section.title"
          class="flex flex-col gap-2"
        >
          <h2 class="font-semibold">{{ section.title }}</h2>
          <p class="text-xs text-(--p-text-muted-color)">{{ section.note }}</p>

          <ul
            class="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2"
          >
            <li
              v-for="item in section.items"
              :key="item.key"
              class="flex flex-col items-center gap-1.5 rounded-lg border border-(--p-content-border-color) p-2 text-center"
              :data-icon-key="item.key"
            >
              <span class="flex h-10 items-center gap-3">
                <template v-if="'primeIcon' in item">
                  <i :class="item.primeIcon" class="text-[2.5rem]!" />
                  <i :class="item.primeIcon" class="text-[1.25rem]!" />
                </template>
                <template v-else>
                  <component
                    :is="item.component"
                    v-bind="item.props"
                    class="size-10 max-h-10 w-auto text-[2.5rem]!"
                  />
                  <component
                    :is="item.component"
                    v-bind="item.props"
                    class="size-5 max-h-5 w-auto text-[1.25rem]!"
                  />
                </template>
              </span>
              <span
                class="text-[0.7rem] leading-tight text-(--p-text-muted-color)"
              >
                {{ item.name }}
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>
