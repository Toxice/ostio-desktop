import { defineConfig } from '@playwright/test'

// The packaged app with its bundled CLI and the real hub: run it after `npm run dist:win`.
export default defineConfig({
  testDir: './test/packaged',
  timeout: 90_000,
  retries: 0,
  workers: 1,
  reporter: 'list'
})
