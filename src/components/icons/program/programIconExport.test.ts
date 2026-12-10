/*
 * Keeps docs/icons/*.svg (the README's program and section icons) in sync
 * with the Vue icon components. After changing an icon, regenerate with:
 *   npx vitest run -u src/components/icons/program/programIconExport.test.ts
 */
import type { Component } from 'vue'
import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import { games, programs, tools } from '@/constants/programs'
import { readmeIcons } from '../readme/readmeIcons'
import ProgramIconTile from './ProgramIconTile.vue'
import ProgramPitchDetectorIcon from './ProgramPitchDetectorIcon.vue'
import { toStandaloneSvg } from './programIconExport'

const allPrograms = [...programs, ...tools, ...games]

function renderIcon(icon: Component) {
  return mount(icon, { global: { components: { ProgramIconTile } } }).html()
}

describe('toStandaloneSvg', () => {
  test('should replace PrimeVue vars with Aura hex tokens', () => {
    /* The pitch detector's tile is emerald; Aura's emerald-600 is #059669 */
    const svg = toStandaloneSvg(renderIcon(ProgramPitchDetectorIcon))

    expect(svg).not.toContain('--p-')
    expect(svg).not.toContain('class=')
    expect(svg).toContain('--icon-strong: #059669')
    expect(svg).toContain('@media (prefers-color-scheme: dark)')
  })
})

describe('programIconExport - README files', () => {
  test.each(
    allPrograms.map((program) => ({ slug: program.route.slice(1), program })),
  )('should match the README file for $slug', async ({ slug, program }) => {
    await expect(toStandaloneSvg(renderIcon(program.icon))).toMatchFileSnapshot(
      `../../../../docs/icons/${slug}.svg`,
    )
  })
})

describe('programIconExport - README section icons', () => {
  test.each(readmeIcons)(
    'should match the README file for $slug',
    async ({ slug, icon }) => {
      await expect(toStandaloneSvg(renderIcon(icon))).toMatchFileSnapshot(
        `../../../../docs/icons/${slug}.svg`,
      )
    },
  )
})
