// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { TRAINING_IDS, type SongId } from './singTheKeysSongs'
import SongSelect from './SongSelect.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

/* A parent that owns songId, as the settings row does */
function mountSelect(songId: SongId) {
  const wrapper = mount(SongSelect, {
    props: {
      songId,
      'onUpdate:songId': (id: SongId) => wrapper.setProps({ songId: id }),
    },
    global: { plugins: [i18n, PrimeVue] },
  })

  return wrapper
}

function kindButton(
  wrapper: ReturnType<typeof mountSelect>,
  label: 'Songs' | 'Training',
) {
  const button = wrapper
    .get('[data-testid="sing-the-keys-song-kind"]')
    .findAll('button')
    .find((candidate) => candidate.text() === label)
  if (!button) throw new Error(`No ${label} button`)

  return button
}

describe('SongSelect', () => {
  test.each([
    { songId: 'twinkle', pressed: 'Songs' },
    { songId: 'scaleThirds', pressed: 'Training' },
  ] as const)('shows $pressed pressed for $songId', ({ songId, pressed }) => {
    const wrapper = mountSelect(songId)

    expect(kindButton(wrapper, pressed).attributes('aria-pressed')).toBe('true')
  })

  test('switching to Training picks the first drill', async () => {
    const wrapper = mountSelect('odeToJoy')
    await kindButton(wrapper, 'Training').trigger('click')

    expect(wrapper.props('songId')).toBe(TRAINING_IDS[0])
  })

  test('switching back to Songs returns to the last song', async () => {
    const wrapper = mountSelect('odeToJoy')
    await kindButton(wrapper, 'Training').trigger('click')
    await wrapper.setProps({ songId: 'brokenChords' })
    await kindButton(wrapper, 'Songs').trigger('click')

    expect(wrapper.props('songId')).toBe('odeToJoy')

    await kindButton(wrapper, 'Training').trigger('click')

    expect(wrapper.props('songId')).toBe('brokenChords')
  })

  /* The other titles are only there to size the select: a screen reader
   * reads the chosen one alone */
  test('shows the chosen title, the sizing copies hidden from screen readers', () => {
    const wrapper = mountSelect('swanLake')
    const shown = wrapper
      .findAll('.p-select-label span')
      .filter((span) => span.element.children.length === 0)
      .filter((span) => span.attributes('aria-hidden') !== 'true')

    expect(shown.map((span) => span.text())).toEqual(['Swan Lake'])
  })

  test('locks the switch during a run', async () => {
    const wrapper = mountSelect('twinkle')
    await wrapper.setProps({ disabled: true })
    await kindButton(wrapper, 'Training').trigger('click')

    expect(wrapper.props('songId')).toBe('twinkle')
  })
})
