import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { startFakeEngine, type FakeEngine, type FakeEngineOptions } from '../fake-engine'

export { expect } from '@playwright/test'
export { emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

/** Nothing on the screen breaks WCAG 2.2 AA, in both themes. */
export async function expectAccessible(page: Page): Promise<void> {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t
    }, theme)
    const { violations } = await new AxeBuilder({ page })
      .setLegacyMode(true)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations, theme).toEqual([])
  }
}

interface LaunchOptions extends FakeEngineOptions {
  env?: Record<string, string>
  /** A folder that comes first on the PATH of the app. */
  bin?: string
}

interface Launched {
  app: ElectronApplication
  page: Page
  fake: FakeEngine
  /** Quits the app and starts it again with the same settings and hub. */
  again: () => Promise<Launched>
}

interface Fixtures {
  /** A temp folder of the test. */
  home: string
  /** Starts the built app with a fake hub, once per test. Both end with the test. */
  launch: (options?: LaunchOptions) => Promise<Launched>
}

export const test = base.extend<Fixtures>({
  home: async ({}, use) => {
    const home = mkdtempSync(join(tmpdir(), 'ostio-e2e-'))
    await use(home)
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  },

  launch: async ({ home }, use, info) => {
    let app: ElectronApplication | undefined
    let fake: FakeEngine | undefined

    await use(async ({ env, bin, ...engine } = {}) => {
      const hub = (fake = await startFakeEngine(engine))
      const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
      const path = process.env[pathKey] ?? ''
      const start = async (): Promise<Launched> => {
        app = await electron.launch({
          args: [appEntry, `--user-data-dir=${join(home, 'profile')}`],
          env: {
            ...process.env,
            [pathKey]: bin ? `${bin}${delimiter}${path}` : path,
            OSTIO_HUB_DIR: hub.dir,
            OSTIO_DESKTOP_STATE: join(home, 'desktop-state.json'),
            OSTIO_NO_AUTOSTART: '1',
            OSTIO_CLI: join(home, 'no-ostio-here'), // never the installed one
            ...env
          } as Record<string, string>
        })
        // Playwright's own `trace` option records nothing from an Electron window
        await app.context().tracing.start({ screenshots: true, snapshots: true, sources: true })
        return { app, page: await app.firstWindow(), fake: hub, again }
      }
      const again = async () => {
        await app?.close()
        return start()
      }
      return start()
    })

    try {
      if (app && info.status !== info.expectedStatus) {
        const path = info.outputPath('app-trace.zip')
        await app.context().tracing.stop({ path })
        await info.attach('trace', { path, contentType: 'application/zip' })
      }
    } catch {
      // The app is gone, and its trace with it. The failure of the test is what counts.
    } finally {
      await app?.close()
      await fake?.stop()
    }
  }
})
