import { defineConfig } from '@playwright/test'

// Real agents, which use the accounts and the usage of the person who runs this. Only by hand: npm run test:agents
export default defineConfig({
  testDir: './test/agents',
  testMatch: '*.spec.ts',
  outputDir: './test-results/agents',
  timeout: 240_000,
  retries: 0,
  workers: 1,
  reporter: 'list'
})
