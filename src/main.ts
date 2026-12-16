import '@/_init.ts'
import 'primeicons/primeicons.css'
import './style.css'

import {
  createRouter,
  createWebHashHistory,
  createWebHistory,
} from 'vue-router'
import { handleHotUpdate, routes } from 'vue-router/auto-routes'

import { i18n } from '@/i18n'
import { createHead } from '@unhead/vue/client'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { registerSW } from 'virtual:pwa-register'
import { createApp } from 'vue'
import App from './App.vue'
import Theme from './theme'

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return

    /*
     * autoUpdate swaps the SW and reloads the tab once a new build is
     * found, but an open tab only checks on navigation. Poll hourly so a
     * left-open tab also picks up a deploy without a manual reload.
     */
    setInterval(() => registration.update(), 60 * 60 * 1000)

    /*
     * An installed iOS PWA resumed from the app switcher is not a
     * navigation, and its timers are frozen while backgrounded, so it can
     * run an old build for up to an hour. Check again whenever it comes
     * back into view, at most once a minute (the check fetches sw.js).
     */
    let lastCheck = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastCheck < 60 * 1000) return
      lastCheck = Date.now()
      void registration.update()
    })
  },
})

/*
  Hash history on github.io (static, no rewrite); HTML5 history on Vercel (syng.fun)
  where vercel.json rewrites all paths to /index.html. Selected at build time via
  VITE_USE_HISTORY_ROUTING (see vite.config.ts).
*/
const useHistory = import.meta.env.VITE_USE_HISTORY_ROUTING === '1'

const router = createRouter({
  history: useHistory
    ? createWebHistory(import.meta.env.BASE_URL)
    : createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    ...routes,
    { path: '/warmup', redirect: '/warm-up' },
    /* Note Rush lived at /pitch-game — keeps old links and bookmarks working */
    { path: '/pitch-game', redirect: '/note-rush' },
    /* Song Analyser lived at /voice-recorder */
    { path: '/voice-recorder', redirect: '/song-analyser' },
    { path: '/voice-recorder-test', redirect: '/_debug/song-analyser' },
    /* Debug pages lived at /<page>-test before they moved under /_debug */
    {
      path: '/:page([a-z-]+)-test',
      /* Sliced from the path: the typed router doesn't know this param */
      redirect: (to) => `/_debug/${to.path.slice(1, -'-test'.length)}`,
    },
  ],
})

if (import.meta.hot) {
  handleHotUpdate(router)
}

/*
 * A page still on an old build can ask for a route chunk the new build has
 * deleted, and Vercel's catch-all rewrite answers it with index.html, so
 * the import fails. Load the route afresh once to pick up the new build;
 * the timestamp stops a chunk that is really broken from looping. Only
 * route loads: a feature's own lazy import (e.g. the AAC encoder) keeps
 * its rejection for its caller to handle. The messages are Safari's (a
 * failed fetch, then HTML served as a script), Chrome's and Firefox's,
 * plus Vite's for a route's CSS.
 */
const CHUNK_LOAD_ERROR =
  /Importing a module script failed|not a valid JavaScript MIME type|dynamically imported module|Unable to preload CSS/i
const STALE_RELOAD_KEY = 'stale-chunk-reload-at'

/* A route that fails to load leaves the page empty under the top bar */
router.onError((error, to) => {
  const lastReload = Number(sessionStorage.getItem(STALE_RELOAD_KEY))
  const isChunkLoadError = CHUNK_LOAD_ERROR.test(String(error?.message))
  if (isChunkLoadError && Date.now() - lastReload > 10 * 1000) {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(Date.now()))
    location.assign(router.resolve(to.fullPath).href)

    return
  }

  self.app.bootGuard?.report(error)
  self.app.bootGuard?.show("This page didn't load")
})

const app = createApp(App)

/*
 * Vue logs setup and render errors instead of throwing them, so a crash
 * while mounting never reaches window.onerror. Hand it to the boot guard
 * in index.html, which shows it if the app hasn't started yet.
 */
app.config.errorHandler = (error, _instance, info) => {
  console.error(error, info)
  self.app.bootGuard?.report(error)
}

app
  .use(createHead())
  .use(createPinia())
  .use(router)
  .use(i18n)
  .use(PrimeVue, {
    theme: {
      preset: Theme,
      options: {
        /* Dark tokens apply while <html> has .p-dark — toggled by useDarkMode from the saved setting or prefers-color-scheme. */
        darkModeSelector: '.p-dark',
      },
    },
  })
  .mount('#app')

/*
 * Started once the first page has rendered, not at mount: the page is a
 * lazy route that renders after the initial navigation, and a crash in its
 * setup is the usual blank page. A failed navigation never calls started;
 * router.onError shows that one.
 */
router
  .isReady()
  .then(() => nextTick())
  .then(() => self.app.bootGuard?.started())
  .catch(() => {})

if (useHistory) {
  const { inject } = await import('@vercel/analytics')
  const { injectSpeedInsights } = await import('@vercel/speed-insights')
  inject()
  injectSpeedInsights()
}

self.app.useErrorToastStore = useErrorToastStore
self.app.useConfettiStore = useConfettiStore
// self.app.useErrorToastStore().addError(`This is a demo error toast. ${new Date().toLocaleTimeString()}`, {  persistent: true})
// self.app.useConfettiStore().fireConfetti()

if (import.meta.env.VITE_DEBUG_LOG === '1') {
  const { initLogger } = await import('@/utils/logger')
  initLogger()
}

if (import.meta.env.DEV || location.href.includes('debug_rainbow=1')) {
  import('@/utils/debugRainbow').then(({ initDebugRainbow }) =>
    initDebugRainbow(),
  )
}

try {
  const micPermission = await navigator.permissions.query({
    name: 'microphone' as PermissionName,
  })
  debugLog('App initialized', micPermission)
  if (micPermission.state === 'denied') {
    const { t } = i18n.global
    useErrorToastStore().addError(t('errors.microphoneDenied'), {
      persistent: true,
    })
  }
} catch {
  console.error('App initialized (Permissions API not supported)')
}
