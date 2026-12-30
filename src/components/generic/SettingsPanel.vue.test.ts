// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import en from '@/locales/en.json'
import SettingsPanel from './SettingsPanel.vue'

const host = vi.hoisted(() => ({ isLocalhost: true }))
vi.mock('@/utils/isLocalhost', () => ({
  get isLocalhost() {
    return host.isLocalhost
  },
}))

const DEBUG_LINK = '[data-testid="settings-debug-pages"]'

const page = { template: '<div />' }

async function mountOpen() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: page }],
  })
  router.push('/')
  await router.isReady()

  const wrapper = mount(SettingsPanel, {
    shallow: true,
    global: {
      plugins: [
        createI18n({ legacy: false, locale: 'en', messages: { en } }),
        router,
      ],
      stubs: {
        RouterLink: false,
        /* The real drawer teleports and animates; this keeps its contract */
        Drawer: {
          name: 'Drawer',
          props: ['visible'],
          template: '<div v-if="visible"><slot /></div>',
        },
      },
    },
  })
  await wrapper.findComponent({ name: 'Button' }).trigger('click')

  return { wrapper, router }
}

beforeEach(() => {
  host.isLocalhost = true
})

describe('SettingsPanel - debug pages link', () => {
  test('should open the debug pages and close the drawer on localhost', async () => {
    const { wrapper, router } = await mountOpen()

    await wrapper.get(DEBUG_LINK).trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/_debug')
    expect(wrapper.find(DEBUG_LINK).exists()).toBe(false)
  })

  test('should not link to the debug pages anywhere else', async () => {
    host.isLocalhost = false
    const { wrapper } = await mountOpen()

    /* The drawer is open, so the link is missing for the right reason */
    expect(wrapper.text()).toContain(en.settings.version)
    expect(wrapper.find(DEBUG_LINK).exists()).toBe(false)
  })
})
