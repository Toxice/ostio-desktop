import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from './fixtures'

test.describe('tray hide and safe quit behavior', () => {
  test('closing with no running terminals quits the app cleanly without stopping the engine', async ({ launch }) => {
    const { app, page, fake } = await launch()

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
  })

  test('closing with a running terminal hides to tray and keeps the terminal alive', async ({ home, launch }) => {
    const workDir = join(home, 'work')
    mkdirSync(workDir)
    const { app, page } = await launch()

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
  })
})
