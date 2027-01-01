import { test, expect, chromium, type Page } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

// Playwright's own launcher needs an inspector that the fuses turn off, so this goes through Chromium's port.
const exe = resolve(__dirname, '../../dist/win-unpacked/Ostio.exe')
const hubPort = 17717
const debugPort = 19333

const terminal = (page: Page) => page.locator('[data-terminal-host="true"]:visible')

async function open(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${name}, `) }).click()
}

async function type(page: Page, line: string): Promise<void> {
  await terminal(page).click()
  await page.keyboard.type(line)
  await page.keyboard.press('Enter')
}

async function inTerminal(page: Page, name: string, line: string, says: string): Promise<void> {
  await open(page, name)
  await page.getByRole('tab', { name: 'Terminal' }).click()
  await type(page, 'cls')
  await type(page, line)
  await expect(terminal(page)).toContainText(says, { timeout: 15_000 })
}

async function openWaiting(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Needs you' }).getByRole('button', { name: /message to allow/ }).click()
}

async function askEachTime(page: Page, name: string): Promise<void> {
  await open(page, name)
  await page.getByRole('tab', { name: 'Messages' }).click()
  await page.getByRole('button', { name: 'Ask me each time' }).click()
  await expect(page.getByText('Every message waits for you')).toBeVisible()
}

/** Allow, and once more where the app warns that the agent may act without asking. */
async function allow(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Allow', exact: true })
  const warning = page.getByText('This agent may act without asking you.')
  await expect(button).toBeEnabled({ timeout: 5_000 })
  await button.click()
  await page.waitForTimeout(400)
  if (await warning.isVisible()) {
    await expect(button).toBeEnabled({ timeout: 5_000 })
    await button.click()
  }
  await expect(button).toBeHidden({ timeout: 5_000 })
}

test('two sessions talk through the packaged app and its own hub', async ({}, info) => {
  test.skip(process.platform !== 'win32' || !existsSync(exe), 'needs npm run dist:win')
  const home = mkdtempSync(join(tmpdir(), 'ostio-packaged-'))
  const folder = join(home, 'work')
  mkdirSync(folder)
  writeFileSync(join(folder, 'hebrew.txt'), 'תריץ npm test בבקשה', 'utf8')

  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: home, OSTIO_HUB_PORT: String(hubPort) }
  delete env['OSTIO_HUB_DIR']
  delete env['OSTIO_CLI']
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  env[pathKey] = (env[pathKey] ?? '')
    .split(delimiter)
    .filter((dir) => dir && !existsSync(join(dir, 'ostio.exe')))
    .join(delimiter)

  const app = spawn(exe, [`--remote-debugging-port=${debugPort}`, `--user-data-dir=${join(home, 'data')}`], {
    env,
    stdio: 'ignore'
  })
  const control = join(home, '.ostio', 'hub', 'control.json')
  try {
    // The app starts the bundled hub by itself.
    await expect.poll(() => existsSync(control), { timeout: 20_000 }).toBe(true)
    expect(JSON.parse(readFileSync(control, 'utf8')).port).toBe(hubPort)
    await expect
      .poll(() => fetch(`http://127.0.0.1:${debugPort}/json/version`).then((r) => r.ok, () => false))
      .toBe(true)
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`)
    const page = browser.contexts()[0].pages()[0]
    await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible({ timeout: 10_000 })

    for (const [term, id, name] of [
      ['term_a', 'aaaa', 'session_a'],
      ['term_b', 'bbbb', 'session_b']
    ]) {
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(folder)
      await dialog.getByLabel('Session name').fill(term)
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(terminal(page)).toBeVisible()
      await type(page, 'cmd /k chcp 65001')
      await expect(terminal(page)).toContainText(/Active code page: 65001[\s\S]*work>/, { timeout: 15_000 })
      await type(page, `set CLAUDE_CODE_SESSION_ID=${id}`)
      await type(page, `ostio share ${name}`)
      await expect(terminal(page)).toContainText(`Shared as "${name}"`, { timeout: 15_000 })
      // It stays in its window, under the name that it was shared with
      await expect(page.getByRole('button', { name: new RegExp(`^${name}, `) })).toBeVisible()
      await expect(page.getByRole('button', { name: new RegExp(`^${term}, `) })).toHaveCount(0)
      await expect(terminal(page)).toBeVisible()
    }

    // Between the user's own sessions nobody is asked (ADR 0019)
    await inTerminal(page, 'session_a', 'ostio send session_b "Which port does the api use?"', 'Sent to session_b.')
    await inTerminal(page, 'session_b', 'ostio read', 'Which port does the api use?')
    // until the user wants to be
    await askEachTime(page, 'session_b')
    await inTerminal(page, 'session_b', 'ostio send session_a "It is 8080."', 'Waiting for your user')
    await openWaiting(page)
    await expect(page.getByRole('heading', { name: 'session_b wants to message session_a' })).toBeVisible()
    await expect(page.getByLabel('Message content')).toContainText('It is 8080.')
    await page.screenshot({ path: info.outputPath('needs-you.png') })
    await allow(page)
    await inTerminal(page, 'session_a', 'ostio read', 'It is 8080.')

    // The user writes to both.
    await open(page, 'session_a')
    await page.getByRole('tab', { name: 'Messages' }).click()
    await page.getByPlaceholder('Message both agents').fill('Use port 9090 from now on.')
    await page.keyboard.press('Enter')
    await expect(page.locator('.message-text', { hasText: 'Use port 9090' })).toBeVisible()
    await inTerminal(page, 'session_a', 'ostio read', 'Use port 9090')
    await inTerminal(page, 'session_b', 'ostio read', 'Use port 9090')

    // Hebrew, in a conversation that asks each time.
    await type(page, 'cls')
    await type(page, 'ostio unshare')
    await type(page, 'ostio share session_c')
    await expect(terminal(page)).toContainText('Shared as "session_c"', { timeout: 15_000 })
    await inTerminal(page, 'session_a', 'ostio send session_c "Hello."', 'Sent to session_c.')
    await askEachTime(page, 'session_c')
    await inTerminal(page, 'session_a', 'ostio send session_c - < hebrew.txt', 'Waiting for your user')
    await openWaiting(page)
    const hebrew = page.getByLabel('Message content').getByText('תריץ npm test בבקשה', { exact: true })
    await expect(hebrew).toHaveCSS('direction', 'rtl')
    await expect(hebrew).toHaveCSS('unicode-bidi', 'isolate')
    await page.screenshot({ path: info.outputPath('hebrew.png') })
    await allow(page)
    await inTerminal(page, 'session_c', 'ostio read', 'npm test')
    await page.screenshot({ path: info.outputPath('terminal.png') })
    await browser.close()
  } finally {
    // The hub outlives the app on purpose, so it is ended by the port it holds.
    const stop = `Get-NetTCPConnection -State Listen -LocalPort ${hubPort} -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`
    for (const [program, args] of [
      ['taskkill', ['/PID', String(app.pid), '/T', '/F']],
      ['powershell', ['-NoProfile', '-Command', stop]]
    ] as const) {
      try {
        execFileSync(program, args, { stdio: 'ignore' })
      } catch {
        // it has ended already
      }
    }
    await new Promise((done) => setTimeout(done, 500))
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  }
})
