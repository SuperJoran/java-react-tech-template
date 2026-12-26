import { defineConfig, devices } from '@playwright/test'

const isCI = !!process.env.CI

/** Tests a running app; start it first (see README.md). Point E2E_BASE_URL at :5173 to test the Vite dev server. */
export default defineConfig({
  testDir: './tests',
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
