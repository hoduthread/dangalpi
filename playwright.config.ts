import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 55000,
  workers: 2,
  use: {
    locale: 'ko-KR',
    baseURL: 'http://127.0.0.1:4173/',
    channel: process.env.CHROME_CHANNEL || 'chrome',
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  },
  webServer: {
    url: 'http://127.0.0.1:4173/',
    command: 'npm run preview -- --port 4173 --strictPort',
    reuseExistingServer: true,
  },
})
