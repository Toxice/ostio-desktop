import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test.describe('tray hide and safe quit behavior', () => {
  test('closing with no running terminals quits the app cleanly without stopping the engine', async () => {
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-quit1-'))
    const stateFile = join(stateDir, 'desktop-state.json')
    const fake = await startFakeEngine({ initialState: emptyState() })

    const app = await electron.launch({
      args: [appEntry],
      env: {
        ...process.env,
        OSTIO_HUB_DIR: fake.dir,
        OSTIO_DESKTOP_STATE: stateFile,
        OSTIO_NO_AUTOSTART: '1'
      }
    })

    try {
      const page = await app.firstWindow()
      await page.waitForLoadState('domcontentloaded')

      const exited = new Promise<void>((resolveExit) => {
        app.process().once('exit', () => resolveExit())
      })

      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].close()
      })
      if (process.platform === 'darwin') {
        // On a Mac an app stays open without windows, until the user quits it.
        await app.evaluate(({ app }) => app.quit())
      }

      await exited

      // Fake engine is still alive (quitting never stops the engine)
      const res = await fetch(`http://127.0.0.1:${fake.port}/api/state`, {
        headers: { 'X-Ostio-Hub': fake.key }
      })
      expect(res.status).toBe(200)
    } finally {
      await fake.stop()
      rmSync(stateDir, { recursive: true, force: true })
    }
  })

  test('closing with a running terminal hides to tray and keeps the terminal alive', async () => {
    const workDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-quit2-work-'))
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-quit2-state-'))
    const stateFile = join(stateDir, 'desktop-state.json')
    const fake = await startFakeEngine({ initialState: emptyState() })

    const app = await electron.launch({
      args: [appEntry],
      env: {
        ...process.env,
        OSTIO_HUB_DIR: fake.dir,
        OSTIO_DESKTOP_STATE: stateFile,
        OSTIO_NO_AUTOSTART: '1'
      }
    })

    try {
      const page = await app.firstWindow()
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(workDir)
      await dialog.getByLabel('Session name').fill('bg_shell')
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.locator('[data-terminal-host="true"]')).toBeVisible()

      // Close the window -> should hide instead of quitting
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].close()
      })
      await page.waitForTimeout(300)

      const stateAfterClose = await app.evaluate(({ BrowserWindow }) => {
        const wins = BrowserWindow.getAllWindows()
        return {
          count: wins.length,
          visible: wins[0]?.isVisible() ?? false
        }
      })
      expect(stateAfterClose.count).toBe(1)
      expect(stateAfterClose.visible).toBe(false)

      // Show window again -> terminal is still running!
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].show()
      })
      const termHost = page.locator('[data-terminal-host="true"]')
      await expect(termHost).toBeVisible()
      await termHost.click()
      await page.keyboard.type('echo STILL_ALIVE_AFTER_HIDE')
      await page.keyboard.press('Enter')
      await expect(termHost).toContainText('STILL_ALIVE_AFTER_HIDE', { timeout: 10_000 })
    } finally {
      await app.evaluate(({ app: electronApp }) => {
        electronApp.exit(0)
      }).catch(() => {})
      await app.close().catch(() => {})
      await fake.stop()
      rmSync(workDir, { recursive: true, force: true })
      rmSync(stateDir, { recursive: true, force: true })
    }
  })
})
