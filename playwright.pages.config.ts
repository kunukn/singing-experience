import { defineConfig, devices } from '@playwright/test'

const PORT = 5556
const BASE_PATH = '/singing-experience/'
const isCI = !!process.env.CI

/* Checks the GitHub Pages build in dist/. Run `npm run build:pages` first. */
export default defineConfig({
  testDir: './e2e/pages',
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    locale: 'en-US',
    // Its cache could answer the reload and hide a file missing from the build.
    serviceWorkers: 'block',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    env: { VITE_BASE_PATH: BASE_PATH },
    url: `http://localhost:${PORT}${BASE_PATH}`,
    // A leftover server could be serving an older build.
    reuseExistingServer: false,
  },
})
