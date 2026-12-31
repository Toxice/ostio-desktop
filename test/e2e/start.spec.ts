import { join } from 'node:path'
import { test, expect } from './fixtures'

test.describe('app window startup and security', () => {
  test('opens a secure window with title Ostio, min size 900x600, no require, and blocks external navigation', async ({ home, launch }) => {
    // No hub is running
    const { app, page } = await launch({ env: { OSTIO_HUB_DIR: join(home, 'hub') } })
    await page.waitForLoadState('domcontentloaded')

    // Window title is Ostio
    const title = await page.title()
    expect(title).toBe('Ostio')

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

    // Direct navigation to https://example.com is blocked by the app, not by a slow network
    const navigation = app.evaluate(
      ({ BrowserWindow }) =>
        new Promise((done) => {
          // Added last, so it runs after the listener of the app
          BrowserWindow.getAllWindows()[0].webContents.once('will-navigate', (event, url) =>
            done({ url, blocked: event.defaultPrevented })
          )
        })
    )
    await page.evaluate(() => {
      window.location.href = 'https://example.com'
    })
    expect(await navigation).toEqual({ url: 'https://example.com/', blocked: true })
    expect(page.url()).toBe(initialUrl)
  })
})
