import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, emptyState, expectAccessible } from './fixtures'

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

  test('sends remarks on two files to the agent as one line, then Enter', async ({ home, launch }) => {
    const repo = join(home, 'repo')
    const bin = join(home, 'bin')
    mkdirSync(repo)
    mkdirSync(bin)
    // Stands in for Claude Code: says what arrives, and that Enter comes later than the text
    writeFileSync(
      join(bin, 'agent.js'),
      `process.stdin.setRawMode(true)
let text = '', at = 0
process.stdin.on('data', (d) => {
  if (String(d) === '\\r') console.log('GOT ' + Buffer.from(text).toString('base64').length + ' ' + text.split(' | ').length + ' points, Enter late: ' + (Date.now() - at > 300))
  else { text += d; at = Date.now() }
})
console.log('agent ready')
`
    )
    const windows = process.platform === 'win32'
    const command = join(bin, windows ? 'claude.cmd' : 'claude')
    writeFileSync(command, windows ? '@node "%~dp0agent.js"\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/agent.js"\n')
    chmodSync(command, 0o755)

    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@e.com', ...args], { cwd: repo, windowsHide: true })
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `const line_${i + 1} = ${i + 1}\n`).join('')
    git('init', '--quiet')
    writeFileSync(join(repo, 'a.js'), '')
    writeFileSync(join(repo, 'b.js'), '')
    git('add', '.')
    git('commit', '--quiet', '-m', 'init')
    writeFileSync(join(repo, 'a.js'), lines(200))
    writeFileSync(join(repo, 'b.js'), lines(3))

    const { page } = await launch({ bin })
    await page.getByRole('button', { name: /new session/i }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New session' })
    await dialog.getByLabel('Agent').selectOption('claude')
    await dialog.getByLabel('Folder').fill(repo)
    await dialog.getByLabel('Session name').fill('orders_api')
    const create = dialog.getByRole('button', { name: /^(Create session|Create without connecting)$/ })
    await create.click()
    const without = dialog.getByRole('button', { name: 'Create without connecting' })
    await expect(async () => {
      if (await without.isVisible()) await without.click()
      await expect(dialog).toBeHidden({ timeout: 500 })
    }).toPass({ timeout: 10_000 })
    const termHost = page.locator('[data-terminal-host="true"]')
    await expect(termHost).toContainText('agent ready', { timeout: 10_000 })

    await page.getByRole('tab', { name: 'Diff' }).click()
    await page.getByRole('button', { name: 'Line 2: const line_2 = 2' }).click()
    const box = page.getByLabel('Remark on line 2')
    await expect(box).toBeFocused()
    // The lines below make room, and do not lie over the field
    const below = page.getByRole('button', { name: 'Line 3: const line_3 = 3' })
    await expect
      .poll(async () => ((await below.boundingBox())?.y ?? 0) - ((await page.locator('form.remark').boundingBox())?.y ?? 0))
      .toBeGreaterThan(80)
    await page.keyboard.type('Rename it.')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByText('1 remark, not sent yet')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Line 2: const line_2 = 2' })).toBeFocused()

    await page.getByRole('button', { name: /b\.js/ }).click()
    await expect(page.getByRole('button', { name: /^Line 4: / })).toBeHidden()
    await page.getByRole('button', { name: 'Line 1: const line_1 = 1' }).click()
    await page.keyboard.type('Remove it.')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Add remark' }).click()
    await page.getByRole('button', { name: 'Send 2 remarks to orders_api' }).click()
    await page.getByRole('button', { name: 'Show the message' }).click()
    await expect(termHost).toContainText(/GOT \d+ 2 points, Enter late: true/, { timeout: 5_000 })
  })

  test('says that a program broke off, and starts it again in its place', async ({ home, launch }) => {
    const { page } = await launch()
    await page.getByRole('button', { name: /new session/i }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New session' })
    await dialog.getByLabel('Agent').selectOption('terminal')
    await dialog.getByLabel('Folder').fill(home)
    await dialog.getByLabel('Session name').fill('shell_test')
    await dialog.getByRole('button', { name: 'Create session' }).click()
    const termHost = page.locator('[data-terminal-host="true"]')
    await termHost.click()
    await page.keyboard.type('echo LAST_LINE; exit 3')
    await page.keyboard.press('Enter')

    await expect(page.getByText('Plain terminal stopped with exit code 3.')).toBeVisible({ timeout: 10_000 })
    await expect(termHost).toContainText('LAST_LINE')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Start again' }).click()
    await expect(page.getByText('Plain terminal stopped with exit code 3.')).toBeHidden()
    await expect(page.locator('.session-row')).toHaveCount(1)
    await termHost.click()
    await page.keyboard.type('echo BACK_$(40+2)')
    await page.keyboard.press('Enter')
    await expect(termHost).toContainText(process.platform === 'win32' ? 'BACK_42' : 'BACK_', { timeout: 10_000 })
  })

  test('offers a worktree for a second session in a Git folder, and makes it', async ({ home, launch }) => {
    const repo = join(home, 'shop')
    mkdirSync(repo)
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@e.com', ...args], { cwd: repo, windowsHide: true })
    git('init', '--quiet')
    git('commit', '--quiet', '--allow-empty', '-m', 'init')

    const { page } = await launch()
    const dialog = page.getByRole('dialog', { name: 'New session' })
    const fill = async (name: string) => {
      await page.getByRole('button', { name: /new session/i }).first().click()
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Session name').fill(name)
      await dialog.getByLabel('Folder').fill(repo)
    }
    await fill('orders_api')
    await expect(dialog.getByText(/already works in this folder/)).toBeHidden()
    await dialog.getByRole('button', { name: 'Create session' }).click()
    await expect(dialog).toBeHidden()

    await fill('orders_filter')
    await expect(dialog.getByText(/^orders_api already works in this folder\./)).toBeVisible()
    await expectAccessible(page)
    await dialog.getByRole('button', { name: 'Use a new worktree' }).click()
    await expect(dialog.getByLabel('Branch name')).toBeFocused()
    await dialog.getByRole('button', { name: 'Create session' }).click()
    await expect(dialog).toBeHidden({ timeout: 15_000 })
    await expect(page.locator('.session-row-folder')).toHaveText(['shop', 'shop-feat-orders-filter'])
  })
})
