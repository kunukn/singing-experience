import Aura from '@primeuix/themes/aura'
import { describe, expect, test } from 'vitest'

/* Vitest empties CSS imports; `test.css` in vite.config.ts lets this one through */
import styleCss from '@/style.css?raw'

import { pitchLineColors } from './pitchLineRenderer'

/*
 * Guards the "Coloured Text" rule in docs/product/design-rules.md: coloured
 * text uses the --app-*-text and --voice-*-text variables, and those stay
 * readable on every surface the app puts text on.
 */

/* WCAG AA for text of any size */
const MIN_CONTRAST = 4.5

/* The surfaces text sits on: page, cards and tinted rows */
const LIGHT_SURFACES = ['#ffffff', '{slate.50}', '{slate.100}']
const DARK_SURFACES = ['{zinc.950}', '{zinc.900}', '{zinc.800}']

const TEXT_VARIABLES = [
  '--app-green-text',
  '--app-red-text',
  '--app-orange-text',
  '--voice-low-text',
  '--voice-high-text',
]

/* Note Rush's streak counter, a violet of its own that isn't a voice */
const STREAK_CLASS = 'text-(--p-violet-400)'
const STREAK_FILES = new Set([
  'NoteRushCompletePanel.vue',
  'NoteRushPlayingPanel.vue',
])

/* Shades too faint for text on white, as a class with its variants (`dark:`,
 * `hover:`) or as a CSS `color`. The primary colour is green-500 there. */
const FAINT_SHADE = String.raw`--p-(?:(?:red|green|orange|violet)-(?:300|400|500)|primary-color)`
const FAINT_TEXT = new RegExp(
  String.raw`(?:[\w-]+:)*text-\(${FAINT_SHADE}\)|(?<![\w-])color: var\(${FAINT_SHADE}\)`,
  'g',
)

const vueSources = import.meta.glob<string>('@/**/*.vue', {
  eager: true,
  query: '?raw',
  import: 'default',
})

function paletteHex(name: string, shade: string): string {
  const palettes = Aura.primitive as Record<string, Record<string, string>>

  return palettes[name][shade]
}

function surfaceHex(surface: string): string {
  const [, name, shade] = surface.match(/^\{(\w+)\.(\d+)\}$/) ?? []

  return name ? paletteHex(name, shade) : surface
}

/* The light value is declared first (:root), the dark one second (.p-dark) */
function textHexPerTheme(variable: string): string[] {
  const declarations = styleCss.matchAll(
    new RegExp(String.raw`${variable}: var\(--p-(\w+)-(\d+)\)`, 'g'),
  )

  return [...declarations].map(([, name, shade]) => paletteHex(name, shade))
}

function hexToRgb(hex: string): string {
  const channels = [1, 3, 5].map((start) =>
    parseInt(hex.slice(start, start + 2), 16),
  )

  return `rgb(${channels.join(', ')})`
}

/* WCAG 2 relative luminance */
function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(first: string, second: string): number {
  const [darker, lighter] = [luminance(first), luminance(second)].sort(
    (a, b) => a - b,
  )

  return (lighter + 0.05) / (darker + 0.05)
}

describe('coloured text rule', () => {
  test('should compute the known WCAG contrasts', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#4ade80', '#ffffff')).toBeCloseTo(1.74, 2)
  })

  test.each(TEXT_VARIABLES)(
    'should keep %s readable on light and dark surfaces',
    (variable) => {
      const hexes = textHexPerTheme(variable)
      expect(hexes).toHaveLength(2)

      const [lightHex, darkHex] = hexes
      const contrasts = [
        ...LIGHT_SURFACES.map((s) => contrast(lightHex, surfaceHex(s))),
        ...DARK_SURFACES.map((s) => contrast(darkHex, surfaceHex(s))),
      ]
      expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(MIN_CONTRAST)
    },
  )

  /* A canvas can't take the variables with an alpha, so the pitch line's label
   * colours are literals that have to follow them */
  test.each([
    { variable: '--app-red-text', state: { isOutOfRange: true } },
    { variable: '--voice-low-text', state: { isOutOfRange: false } },
    {
      variable: '--voice-high-text',
      state: { isOutOfRange: false, isHighLane: true },
    },
  ])(
    'should draw the pitch line label in the shades of $variable',
    ({ variable, state }) => {
      const labels = [false, true].map(
        (isDark) => pitchLineColors({ ...state, isDark }).label,
      )
      expect(labels).toEqual(textHexPerTheme(variable).map(hexToRgb))
    },
  )

  test('should not use a shade too faint for light mode as a text colour', () => {
    const offenders = Object.entries(vueSources).flatMap(([path, source]) => {
      const file = path.split('/').at(-1)!

      return [...source.matchAll(FAINT_TEXT)]
        .map(([match]) => match)
        .filter((match) => !match.includes('dark:'))
        .filter((match) => !(match === STREAK_CLASS && STREAK_FILES.has(file)))
        .map((match) => `${path}: ${match}`)
    })

    expect(Object.keys(vueSources).length).toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })
})
