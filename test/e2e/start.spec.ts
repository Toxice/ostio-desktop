import { test, expect, _electron as electron } from '@playwright/test'
import { resolve } from 'node:path'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test.describe('app window startup and security', () => {
  test('opens a secure window with title Actum, min size 900x600, no require, and blocks external navigation', async () => {
    const app = await electron.launch({
      args: [appEntry],
      env: { ...process.env, ACTUM_NO_AUTOSTART: '1' }
    })

    try {
      const page = await app.firstWindow()
      await page.waitForLoadState('domcontentloaded')

      // Window title is Actum
      const title = await page.title()
      expect(title).toBe('Actum')

      // Inside the window, typeof require is "undefined"
      const requireType = await page.evaluate(() => typeof (globalThis as Record<string, unknown>).require)
      expect(requireType).toBe('undefined')

      // Minimum size is [900, 600]
      const minSize = await app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0]
        return win.getMinimumSize()
      })
      expect(minSize).toEqual([900, 600])

      // Sandbox and strict CSP verified inside the renderer
      const env = await page.evaluate(() => {
        const g = globalThis as Record<string, unknown>
        const csp =
          document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? ''
        return {
          processType: typeof g.process,
          csp
        }
      })
      expect(env.processType).toBe('undefined')
      expect(env.csp).toContain("default-src 'none'")
      expect(env.csp).toContain("connect-src 'none'")

      // Opening https://example.com via window.open is blocked
      const initialUrl = page.url()
      const popupResult = await page.evaluate(() => {
        const w = window.open('https://example.com')
        return w === null
      })
      expect(popupResult).toBe(true)
      expect(app.windows()).toHaveLength(1)

      // Direct navigation to https://example.com is blocked
      await page.evaluate(() => {
        window.location.href = 'https://example.com'
      })
      await page.waitForTimeout(300)
      expect(page.url()).toBe(initialUrl)
    } finally {
      await app.close()
    }
  })
})
