// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import GameEndActions from './GameEndActions.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

function mountActions(slot?: string) {
  return mount(GameEndActions, {
    slots: slot ? { default: slot } : {},
    global: { plugins: [i18n, PrimeVue] },
  })
}

describe('GameEndActions', () => {
  test('should ask to play again when Play Again is pressed', async () => {
    const wrapper = mountActions()
    const button = wrapper.get('[data-testid="game-play-again"]')
    expect(button.text()).toBe('Play Again')

    await button.trigger('click')

    expect(wrapper.emitted('playAgain')).toHaveLength(1)
    expect(wrapper.emitted('settings')).toBeUndefined()
  })

  test('should ask for the settings when Settings is pressed', async () => {
    const wrapper = mountActions()
    const button = wrapper.get('[data-testid="game-settings"]')
    expect(button.text()).toBe('Settings')

    await button.trigger('click')

    expect(wrapper.emitted('settings')).toHaveLength(1)
    expect(wrapper.emitted('playAgain')).toBeUndefined()
  })

  test('should show extra controls passed in the slot', () => {
    const wrapper = mountActions('<span data-testid="extra">Snap</span>')

    expect(wrapper.get('[data-testid="extra"]').text()).toBe('Snap')
  })
})
