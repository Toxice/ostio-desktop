import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test.describe('terminal tab end-to-end', () => {
  test('echoes typed text, preserves output across tabs, routes Ctrl+N/Escape to terminal and Ctrl+Shift+U/M to app', async () => {
    const workDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-term-work-'))
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-term-state-'))
    const stateFile = join(stateDir, 'desktop-state.json')

    const fake = await startFakeEngine({
      initialState: emptyState({
        requests: [
          {
            id: 'req-1',
            name: 'dana',
            said_name: 'dana',
            address: 'dana.example',
            back_invite: false,
            asked: '2026-12-29T10:00:00Z',
            check: '123-456'
          }
        ]
      })
    })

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
      // Open New session dialog from rail button
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await expect(dialog).toBeVisible()

      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(workDir)
      await dialog.getByLabel('Session name').fill('shell_test')
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(dialog).toBeHidden()

      // Terminal host should mount and focus
      const termHost = page.locator('[data-terminal-host="true"]')
      await expect(termHost).toBeVisible()
      await termHost.click()

      // Type a command and verify output comes back
      await page.keyboard.type('echo OSTIO_TERM_ECHO_42')
      await page.keyboard.press('Enter')

      await expect(termHost).toContainText('OSTIO_TERM_ECHO_42', { timeout: 10_000 })

      // Switch tab to Messages and back to Terminal: output is preserved
      await page.getByRole('tab', { name: 'Messages' }).click()
      await page.getByRole('tab', { name: 'Terminal' }).click()
      await expect(termHost).toContainText('OSTIO_TERM_ECHO_42', { timeout: 5_000 })

      // Focus terminal: Ctrl+N and Escape must NOT open New session dialog
      await termHost.click()
      await page.keyboard.press('Control+n')
      await page.waitForTimeout(150)
      await expect(page.getByRole('dialog', { name: 'New session' })).toBeHidden()

      await page.keyboard.press('Escape')
      await page.waitForTimeout(100)
      await expect(termHost).toBeVisible()

      // Ctrl+Shift+U reaches the app and focuses approval heading
      await page.keyboard.press('Control+Shift+U')
      const approvalHeading = page.getByRole('heading', { name: 'dana wants to connect' })
      await expect(approvalHeading).toBeFocused()

      // Refocus terminal, then Ctrl+Shift+M leaves terminal and focuses message composer
      await termHost.click()
      await page.keyboard.press('Control+Shift+M')
      const composer = page.getByPlaceholder('Message shell_test')
      await expect(composer).toBeFocused()
    } finally {
      await app.close()
      await fake.stop()
      rmSync(workDir, { recursive: true, force: true })
      rmSync(stateDir, { recursive: true, force: true })
    }
  })
})
