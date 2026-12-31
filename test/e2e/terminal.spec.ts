import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, emptyState } from './fixtures'

test.describe('terminal tab end-to-end', () => {
  test('echoes typed text, preserves output across tabs, routes Ctrl+N/Escape to terminal and Ctrl+Shift+U/M to app', async ({ home, launch }) => {
    const workDir = join(home, 'work')
    mkdirSync(workDir)
    // Says which keys the terminal gets
    writeFileSync(
      join(workDir, 'keys.js'),
      `process.stdin.setRawMode(true)
process.stdin.on('data', (keys) => console.log('KEYS ' + [...keys]))
console.log('KEYS ready')
`
    )

    const { page } = await launch({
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

    // Focus terminal: Ctrl+N and Escape go to the program in it, and Ctrl+N opens no dialog
    await termHost.click()
    await page.keyboard.type('node keys.js')
    await page.keyboard.press('Enter')
    await expect(termHost).toContainText('KEYS ready', { timeout: 10_000 })
    await page.keyboard.press('Control+n')
    await expect(termHost).toContainText('KEYS 14')
    await expect(page.getByRole('dialog', { name: 'New session' })).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(termHost).toContainText('KEYS 27')

    // Ctrl+Shift+U reaches the app and focuses approval heading
    await page.keyboard.press('Control+Shift+U')
    const approvalHeading = page.getByRole('heading', { name: 'dana wants to connect' })
    await expect(approvalHeading).toBeFocused()

    // Refocus terminal, then Ctrl+Shift+M leaves terminal and focuses message composer
    await termHost.click()
    await page.keyboard.press('Control+Shift+M')
    const composer = page.getByPlaceholder('Message shell_test')
    await expect(composer).toBeFocused()
  })
})
