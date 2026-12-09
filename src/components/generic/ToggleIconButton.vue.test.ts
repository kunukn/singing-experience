import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { breakpointsTailwind } from '@vueuse/core'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { BREAKPOINT_XS_PX } from '@/constants/breakpoints'
import { programControls } from '@/constants/programControls'
import ToggleIconButton from './ToggleIconButton.vue'
import type { ToggleLabelFrom } from './toggleIconButton'

const LABEL = 'See my voice'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

/* A screen this wide: every (min-width: Npx) query matches when N ≤ width */
function setScreenWidth(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: Number(query.match(/min-width:\s*([\d.]+)px/)?.[1]) <= width,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
}

function mountToggle(labelFrom?: ToggleLabelFrom, modelValue = false) {
  return mount(ToggleIconButton, {
    props: { modelValue, control: 'seeMyVoice', labelFrom },
    global: { plugins: [i18n, PrimeVue] },
  })
}

describe('ToggleIconButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  /* No labelFrom means md. */
  test.each([
    { labelFrom: undefined, startsAtPx: breakpointsTailwind.md },
    { labelFrom: 'xs', startsAtPx: BREAKPOINT_XS_PX },
    { labelFrom: 'sm', startsAtPx: breakpointsTailwind.sm },
    { labelFrom: 'lg', startsAtPx: breakpointsTailwind.lg },
  ] as const)(
    'should show the text from the $labelFrom breakpoint up, not a pixel below',
    ({ labelFrom, startsAtPx }) => {
      setScreenWidth(startsAtPx - 1)
      expect(mountToggle(labelFrom).get('button').text()).not.toContain(LABEL)

      setScreenWidth(startsAtPx)
      const button = mountToggle(labelFrom).get('button')

      expect(button.text()).toContain(LABEL)
      expect(button.attributes('aria-label')).toBe(LABEL)
    },
  )

  test.each([
    { labelFrom: 'always', width: 320, isShown: true },
    { labelFrom: 'never', width: 1920, isShown: false },
  ] as const)(
    'should show the text with labelFrom $labelFrom at $width px: $isShown',
    ({ labelFrom, width, isShown }) => {
      setScreenWidth(width)
      const button = mountToggle(labelFrom).get('button')

      expect(button.text().includes(LABEL)).toBe(isShown)
      expect(button.attributes('aria-label')).toBe(LABEL)
    },
  )

  /* The icon names the toggle; the border, not the icon, shows the state */
  test('should draw the same icon on and off', () => {
    const iconClass = (isOn: boolean) =>
      mountToggle(undefined, isOn).get('.p-button-icon').classes()

    expect(iconClass(true)).toEqual(iconClass(false))
    expect(iconClass(true)).toEqual(
      expect.arrayContaining(programControls.seeMyVoice.icon.split(' ')),
    )
  })

  test('should take its text breakpoint from the control when none is given', () => {
    setScreenWidth(1920)
    const wrapper = mount(ToggleIconButton, {
      props: { modelValue: false, control: 'noteLog' },
      global: { plugins: [i18n, PrimeVue] },
    })

    expect(wrapper.get('button').text()).toBe('')
  })

  test('should flip its value when clicked', async () => {
    const wrapper = mountToggle()

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
  })
})
