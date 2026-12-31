import { test, expect, _electron as electron, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { startFakeEngine, emptyState, type FakeEngine } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')
const shotsDir = resolve(__dirname, '../../test-results/first-day')

async function withApp(run: (page: Page, home: string, fake: FakeEngine) => Promise<void>) {
  mkdirSync(shotsDir, { recursive: true })
  const home = mkdtempSync(join(tmpdir(), 'ostio-e2e-first-day-'))
  mkdirSync(join(home, 'bin'))
  const fake = await startFakeEngine({ initialState: emptyState() })
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const app = await electron.launch({
    args: [appEntry],
    env: {
      ...process.env,
      [pathKey as 'PATH']: `${join(home, 'bin')}${delimiter}${process.env[pathKey]}`,
      OSTIO_HUB_DIR: fake.dir,
      OSTIO_DESKTOP_STATE: join(home, 'desktop-state.json'),
      OSTIO_CLI: join(home, 'no-ostio-here'),
      OSTIO_NO_AUTOSTART: '1'
    }
  })
  try {
    await run(await app.firstWindow(), home, fake)
  } finally {
    await app.close()
    await fake.stop()
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

/** Both themes: a picture, and no accessibility problem. */
async function looks(page: Page, name: string) {
  for (const theme of ['dark', 'light'] as const) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
    await page.screenshot({ path: join(shotsDir, `${name}-${theme}.png`) })
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .setLegacyMode(true)
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([])
  }
}

test('a practice message reaches the other practice agent, and nothing reaches the hub', async () => {
  await withApp(async (page, _home, fake) => {
    await looks(page, '1-empty')
    await page.getByRole('button', { name: 'Try a practice message' }).click()
    await expect(page.getByRole('heading', { name: 'practice_a wants to message practice_b' })).toBeVisible()
    await looks(page, '1-waits')
    await page.getByRole('button', { name: 'Allow', exact: true }).click()
    await expect(page.getByText('Done. I use "title" now.')).toBeVisible()
    await looks(page, '1-answered')
    expect(fake.calls.filter((c) => c.method !== 'GET')).toEqual([])
    await page.getByRole('button', { name: 'End practice' }).click()
    await expect(page.getByText('No sessions yet')).toBeVisible()

    // A real request takes the place of practice
    await page.getByRole('button', { name: 'Try a practice message' }).click()
    fake.setState(
      emptyState({
        requests: [
          { id: 'r1', name: 'dana', said_name: 'dana', address: '', back_invite: false, asked: new Date().toISOString() }
        ]
      })
    )
    await expect(page.getByRole('heading', { name: 'dana wants to connect' })).toBeVisible()
    await expect(page.getByText('End practice')).toBeHidden()
  })
})

test('finds an agent that was installed while the app is open', async () => {
  await withApp(async (page, home) => {
    await page.getByRole('button', { name: /new session/i }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New session' })
    await dialog.getByRole('button', { name: 'My agent is not here' }).click()
    await looks(page, '2-help')
    const missing = dialog.getByRole('listitem').filter({ hasText: 'Not found' }).first()
    test.skip((await missing.count()) === 0, 'every agent is installed on this computer')
    const command = await missing.locator('.look-command').innerText()
    const name = await missing.locator('.look-name').innerText()

    const file = join(home, 'bin', process.platform === 'win32' ? `${command}.cmd` : command)
    writeFileSync(file, process.platform === 'win32' ? '@echo off\r\n' : '#!/bin/sh\n')
    chmodSync(file, 0o755)
    await dialog.getByRole('button', { name: 'Look again' }).click()
    await expect(dialog.getByText(`Found ${name}. You can choose it now.`)).toBeVisible()
    await expect(dialog.getByLabel('Agent').locator('option:checked')).toHaveText(name)
  })
})

test('leads from one shared session to the first message', async () => {
  await withApp(async (page, home, fake) => {
    const names = ['orders_api', 'orders_web']
    for (const name of names) {
      mkdirSync(join(home, name))
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(join(home, name))
      await dialog.getByLabel('Session name').fill(name)
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(page.locator('.titlebar-session-name')).toHaveText(name)
    }
    const share = (list: string[]) =>
      fake.setState(
        emptyState({
          sessions: list.map((name) => ({
            id: `terminal:${name}`,
            agent: 'Plain terminal',
            name,
            folder: join(home, name),
            status: 'idle',
            asks: false,
            blind: false,
            seen: new Date(Date.now() + 1000).toISOString()
          }))
        })
      )
    const open = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) }).click()
    const tab = (name: string) => page.getByRole('tab', { name }).click()

    share(['orders_api'])
    await open('orders_api')
    await expect(page.getByText('Share a second session.')).toBeVisible()
    await looks(page, '3-second-terminal')
    await tab('Messages')
    await expect(page.getByRole('heading', { name: 'Share a second session' })).toBeVisible()
    await looks(page, '3-second')
    await page.getByRole('button', { name: 'Open orders_web' }).click()
    await expect(page.locator('.titlebar-session-name')).toHaveText('orders_web')

    share(names)
    await open('orders_api')
    await expect(
      page.getByRole('heading', { name: 'orders_api and orders_web can write to each other' })
    ).toBeVisible()
    await looks(page, '3-ready')
    await page.getByRole('button', { name: 'Put it in the terminal' }).click()
    await expect(page.locator('.terminal-host')).toContainText('Ask orders_web to tell you in one sentence')
    await looks(page, '3-ready-terminal')
    // Not sent: the shell would complain about a command called Ask
    await page.waitForTimeout(500)
    await expect(page.locator('.terminal-host')).not.toContainText(/not recognized|not found/)
  })
})
