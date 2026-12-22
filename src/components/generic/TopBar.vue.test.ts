// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import en from '@/locales/en.json'
import TopBar from './TopBar.vue'

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const page = { template: '<div />' }

/* The browser's own answer; it stays silent when the state changes, as on iOS */
function stubMicPermission(state: PermissionState) {
  const status = Object.assign(new EventTarget(), { state })
  vi.stubGlobal('navigator', {
    permissions: { query: async () => status },
  })

  return status
}

afterEach(() => {
  vi.unstubAllGlobals()
})

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page, meta: { isLandingPage: true } },
      { path: '/:pathMatch(.*)*', component: page },
    ],
  })
  router.push(path)
  await router.isReady()

  return mount(TopBar, {
    shallow: true,
    global: {
      plugins: [i18n, router],
      /* Shallow's own stub would drop the icon inside the link */
      stubs: { RouterLink: RouterLinkStub },
    },
  })
}

describe('TopBar', () => {
  test.each(['/', '/games', '/note-rush'])(
    'should link to the best scores on %s',
    async (path) => {
      const wrapper = await mountAt(path)

      expect(wrapper.findComponent({ name: 'RecordsButton' }).exists()).toBe(
        true,
      )
    },
  )

  test.each(['/tuner', '/records'])(
    'should not link to the best scores on %s',
    async (path) => {
      const wrapper = await mountAt(path)

      expect(wrapper.findComponent({ name: 'RecordsButton' }).exists()).toBe(
        false,
      )
    },
  )

  test.each([
    { path: '/', programKey: 'home' },
    { path: '/records', programKey: 'records' },
    { path: '/note-rush', programKey: 'noteRush' },
  ])(
    'should offer the $programKey guide on $path',
    async ({ path, programKey }) => {
      const wrapper = await mountAt(path)

      expect(
        wrapper
          .findComponent({ name: 'ProgramHelpButton' })
          .props('programKey'),
      ).toBe(programKey)
    },
  )

  test.each<{ state: PermissionState; hue: string }>([
    { state: 'granted', hue: 'green' },
    { state: 'denied', hue: 'red' },
    { state: 'prompt', hue: 'surface' },
  ])(
    'should tint the home link $hue when the mic is $state',
    async ({ state, hue }) => {
      stubMicPermission(state)
      const wrapper = await mountAt('/note-rush')
      await flushPromises()

      expect(
        wrapper.findComponent({ name: 'BrandMarkIcon' }).props('hue'),
      ).toBe(hue)
    },
  )

  test('should pick up a mic grant the browser never announced on the next page', async () => {
    const status = stubMicPermission('prompt')
    const wrapper = await mountAt('/note-rush')
    await flushPromises()

    status.state = 'granted'
    await wrapper.vm.$router.push('/games')
    await flushPromises()

    expect(wrapper.findComponent({ name: 'BrandMarkIcon' }).props('hue')).toBe(
      'green',
    )
  })
})
