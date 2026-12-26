/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { CodeInspectorPlugin } from 'code-inspector-plugin'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import AutoImport from 'unplugin-auto-import/vite'
import { PrimeVueResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, loadEnv } from 'vite'
import { configDefaults } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import vueDevTools from 'vite-plugin-vue-devtools'
import VueRouter from 'vue-router/vite'
import { ROUTE_META } from './src/constants/routeMeta.ts'
import { allSampleUrls } from './src/constants/sampleManifest.ts'

dayjs.extend(utc)

// Plugin to inject build timestamp into HTML
function injectBuildTime(env: Record<string, string>) {
  return {
    name: 'inject-build-time',
    transformIndexHtml(html: string) {
      const buildTime = `utc_${dayjs.utc().format('YYYY-MM-DD_HHmmss')}`
      let next = html.replace(
        '<html lang="en" ',
        `<html lang="en" data-build="${buildTime}" `,
      )
      /*
       * github.io build is a duplicate deploy under /singing-experience/.
       * Prevent it from competing with syng.fun in search by injecting a
       * robots noindex tag on that build only. Vercel build keeps default.
       */
      if (env.VITE_USE_HISTORY_ROUTING === '0') {
        next = next.replace(
          '<meta charset="UTF-8" />',
          '<meta charset="UTF-8" />\n    <meta name="robots" content="noindex" />',
        )
      }
      return next
    },
  }
}

/*
 * Emit a sitemap.xml at build time targeting the syng.fun deploy.
 * Skipped on the github.io build (VITE_USE_HISTORY_ROUTING=0) since that
 * deploy is noindex'd and uses hash routing under a sub-path.
 */
function emitSitemap(env: Record<string, string>) {
  /* Every route with SEO metadata. Test pages and the [...pathMatch] 404
   * have no entry, so they stay out of the sitemap. */
  const ROUTES = Object.keys(ROUTE_META)
  const ORIGIN = 'https://www.syng.fun'

  return {
    name: 'emit-sitemap',
    apply: 'build' as const,
    closeBundle() {
      if (env.VITE_USE_HISTORY_ROUTING === '0') return

      const lastmod = dayjs.utc().format('YYYY-MM-DD')
      const urls = ROUTES.map(
        (path) =>
          `  <url>\n    <loc>${ORIGIN}${path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${path === '/' ? '1.0' : '0.8'}</priority>\n  </url>`,
      ).join('\n')
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
      writeFileSync(resolve(import.meta.dirname, 'dist/sitemap.xml'), xml)
    },
  }
}

/*
 * Short hash of the commit being built, so a deployed build can be matched to
 * `git log`. Vercel builds have no .git folder, so read its env var first;
 * GitHub Actions sets GITHUB_SHA. A local build from a working tree with
 * uncommitted changes gets "-dirty". Empty when git isn't available.
 */
function commitHash(): string {
  const fromCi = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA
  if (fromCi) return fromCi.slice(0, 7)

  try {
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    const hash = git('rev-parse', '--short=7', 'HEAD')
    const isDirty = git('status', '--porcelain') !== ''

    return isDirty ? `${hash}-dirty` : hash
  } catch {
    return ''
  }
}

/*
 * UTC build stamp and commit shown in the Settings footer, e.g.
 * `Y26-12-06_1458 · b53a809`.
 */
function buildVersion(): string {
  const stamp = 'Y' + dayjs.utc().format('YY-MM-DD_HHmm')
  const hash = commitHash()

  return hash ? `${stamp} · ${hash}` : stamp
}

export default defineConfig(({ command, mode }) => {
  // Load env file based on `mode` in the current working directory.
  const env = loadEnv(mode, process.cwd(), '')
  const isCodeInspectorEnabled = ['1', 'true'].includes(env.VITE_CODE_INSPECTOR)

  return {
    /*
     * Pinned to this file's folder. The default is the working directory, so
     * running vitest from inside a feature folder made the plugins below write
     * their generated typed-router.d.ts, auto-imports.d.ts and components.d.ts
     * into that folder.
     */
    root: import.meta.dirname,
    /*
     * Local dev, local preview, and Vercel all use base `/` with history routing.
     * The github.io deploy is the only target that needs hash routing under
     * `/singing-experience/`; `npm run build:pages` sets VITE_BASE_PATH and
     * VITE_USE_HISTORY_ROUTING=0 to opt in.
     */
    base: env.VITE_BASE_PATH ?? '/',
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(buildVersion()),
      'import.meta.env.VITE_USE_HISTORY_ROUTING': JSON.stringify(
        env.VITE_USE_HISTORY_ROUTING ?? '1',
      ),
    },
    plugins: [
      // Combination keys for Mac are Option + Shift; for Windows, it's Alt + Shift
      ...(isCodeInspectorEnabled
        ? [CodeInspectorPlugin({ bundler: 'vite', escapeTags: [] })]
        : []),
      /* Report the inspector state only when a dev server starts. Logging at
       * config load printed it on every build, test run and knip pass, and
       * knip loads this config several times. */
      {
        name: 'log-code-inspector-state',
        apply: 'serve',
        configureServer(server) {
          server.config.logger.info(
            `Code Inspector: ${isCodeInspectorEnabled ? 'on' : 'off'}`,
          )
        },
      },

      /* Dev-only: this plugin opens an inspector server and has been observed
       * to occasionally stall `vite build` in non-TTY environments (pre-push). */
      command === 'serve' && vueDevTools(),
      injectBuildTime(env),
      emitSitemap(env),
      tailwindcss(),
      /* This plugin resolves against the working directory rather than Vite's
       * root, so it is pinned separately. */
      VueRouter({ root: import.meta.dirname }),
      AutoImport({
        imports: [
          'vue',
          'vue-router',
          'vue-i18n',
          { '@/utils/logger': ['debugLog'] },
          { pinia: ['storeToRefs', 'defineStore'] },
        ],
        dirs: ['./src/composables/**', './src/stores/**'],
        dts: './src/auto-imports.d.ts',
        /* The default 'append' never prunes, so moved or deleted composables
         * stayed declared as globals that type-check but are undefined at runtime. */
        dtsMode: 'overwrite',
        vueTemplate: true,
      }),
      Components({
        dirs: ['./src/components'],
        dts: './src/components.d.ts',
        resolvers: [
          PrimeVueResolver({ prefix: 'Prime' }),
          /* PrimeVueResolver doesn't yet know about PrimeVue 4's renamed components */
          (name: string) => {
            const v4Renames: Record<string, string> = {
              PrimeSelect: 'primevue/select',
              PrimeToggleSwitch: 'primevue/toggleswitch',
              /* PrimeVue 4's new Tabs API — the resolver still only knows the
               * deprecated TabView/TabPanel, so map these by hand. */
              PrimeTabs: 'primevue/tabs',
              PrimeTabList: 'primevue/tablist',
              PrimeTab: 'primevue/tab',
              PrimeTabPanels: 'primevue/tabpanels',
              PrimeTabPanel: 'primevue/tabpanel',
              /* PrimeVue 4 renamed OverlayPanel to Popover */
              PrimePopover: 'primevue/popover',
            }

            return v4Renames[name] ? { from: v4Renames[name] } : undefined
          },
        ],
      }),
      vue(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Singing Experience',
          short_name: 'Syng',
          description:
            'Pitch detector, vocal warm-up, tuner and singing games. Practice singing and train your ear — free, private, works offline.',
          theme_color: '#4f46e5',
          background_color: '#ffffff',
          display: 'fullscreen',
          /*
           * Launch marker: the OS opens an installed PWA at start_url, so
           * its document URL carries ?mode=pwa. A normal website visited by
           * URL never has it. This disambiguates a launched fullscreen PWA
           * from a normal site that merely called requestFullscreen() —
           * both report `display-mode: fullscreen` (see
           * useIsInstalledPwa.ts). Relative './' respects the deployed base
           * (root on Vercel, subpath on github.io) and both routing modes.
           */
          start_url: './?mode=pwa',
          /*
           * syng.fun (Vercel, default build) ships the captioned "syng" icon
           * variant so the two installs are visually distinguishable on a
           * home screen. github.io build (VITE_USE_HISTORY_ROUTING=0) keeps
           * the original.
           */
          icons: (() => {
            const suffix = env.VITE_USE_HISTORY_ROUTING === '0' ? '' : '-syng'
            return [
              {
                src: `icons/pwa-192x192${suffix}.png`,
                sizes: '192x192',
                type: 'image/png',
              },
              {
                src: `icons/pwa-512x512${suffix}.png`,
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any maskable',
              },
            ]
          })(),
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          /* The WASM AAC encoder (~1.1 MB) only runs for a Song Analyser
           * "Small file" in browsers without native AAC, mainly Firefox, so
           * it's fetched on demand instead of by every visitor.
           * social-preview.png is the link-share card: crawlers fetch it, the
           * app never shows it. */
          globIgnores: ['**/mediabunny-aac-encoder-*.js', 'social-preview.png'],
          /* The service worker answers every page navigation with index.html, so
           * without this sitemap.xml and robots.txt open as the app's not-found
           * page. */
          navigateFallbackDenylist: [/\.(?:xml|txt)$/],
          additionalManifestEntries: allSampleUrls.map((url) => ({
            url,
            revision: null,
          })),
          runtimeCaching: [
            {
              urlPattern: /\.(?:mp3|wav)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'audio-cache',
                expiration: {
                  maxEntries: 60, // enough for all current samples with headroom
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '~': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    build: {
      /* The largest chunks are lazy-loaded vendor libs that never bloat the
       * initial load: the WASM AAC encoder (~1.1 MB, see compressTake.ts) and
       * abcjs (~500 kB, see GraceKellySheet.vue). Raise the warning ceiling
       * above them while still catching new regressions. */
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        /*
         * @vueuse/core's published dist places a couple of #__PURE__
         * annotations in positions Rolldown (Vite 8) won't honor, producing
         * harmless INVALID_ANNOTATION build warnings. The code is third-party
         * and the only effect is two functions aren't tree-shaken as pure.
         * Drop those specific warnings so real annotation issues in our own
         * code still surface.
         */
        onLog(level, log, handler) {
          if (
            log.code === 'INVALID_ANNOTATION' &&
            log.message.includes('@vueuse/core')
          ) {
            return
          }

          handler(level, log)
        },
      },
    },
    test: {
      /* Pure-logic tests run in plain Node. A file that needs the DOM
       * (mounts a component, touches window, localStorage or Pinia's
       * persisted refs) opts in on its first line:
       *   // @vitest-environment happy-dom
       * Building a happy-dom window per file was ~60% of the run, so the
       * split cuts the suite by about a third. */
      environment: 'node',
      /* Worker threads start faster than the default child processes. */
      pool: 'threads',
      /* Vitest empties CSS imports, `?raw` ones too. Let the raw text of
       * style.css through for colouredTextContrast.test.ts. */
      css: { include: [/style\.css\?raw/] },
      /* e2e/*.spec.ts are Playwright specs (npm run e2e). Vitest's default
       * include matches *.spec.ts too and would try to run them. */
      exclude: [...configDefaults.exclude, 'e2e/**'],
      experimental: {
        /* Silences two speed hints whose suggestions break tests (2026-11-15):
         * pool: 'vmThreads' fails 5 tests, and isolate: false leaks state
         * between files (localStorage, module state), failing a different
         * set of tests on each run. */
        diagnostics: { environment: false, isolate: false },
      },
    },
  }
})
