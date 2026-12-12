import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const engine = process.env.ATLAS_ENGINE || 'chromium'
if (engine !== 'chromium' && engine !== 'firefox' && engine !== 'webkit')
  throw Error('Invalid ATLAS_ENGINE.')
const baseURL = 'http://127.0.0.1:14311'
export default defineConfig({
  testDir: './test',
  testMatch: '**/*.spec.ts',
  timeout: 45_000,
  expect: { timeout: 7_000, toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.004 } },
  workers: 2,
  fullyParallel: true,
  reporter: 'line',
  snapshotPathTemplate: '{testDir}/visual/{arg}{ext}',
  use: {
    baseURL,
    browserName: engine,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    launchOptions:
      engine !== 'chromium'
        ? {}
        : { executablePath: process.env.CHROME_PATH || (existsSync(chrome) ? chrome : undefined) },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command:
      (process.env.ATLAS_PREBUILT ? '' : 'npm run build && ') +
      'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 14311 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 200_000,
  },
})
