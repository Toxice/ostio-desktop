import { test, expect, _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test('sharing one session leaves the others alone and keeps it open', async () => {
  const home = mkdtempSync(join(tmpdir(), 'ostio-e2e-share-'))
  const fake = await startFakeEngine({ initialState: emptyState() })
  const app = await electron.launch({
    args: [appEntry],
    env: {
      ...process.env,
      OSTIO_HUB_DIR: fake.dir,
      OSTIO_DESKTOP_STATE: join(home, 'desktop-state.json'),
      OSTIO_NO_AUTOSTART: '1'
    }
  })
  try {
    const page = await app.firstWindow()
    const openName = page.locator('.titlebar-session-name')
    for (const name of ['first', 'second']) {
      mkdirSync(join(home, name))
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(join(home, name))
      await dialog.getByLabel('Session name').fill(name)
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(openName).toHaveText(name)
    }

    const open = (name: string) =>
      page.getByRole('button', { name: new RegExp(`^${name}, `) }).click()
    await open('first')
    await page.getByRole('button', { name: 'Share with other agents' }).click()
    await expect(page.getByRole('button', { name: 'Share command sent' })).toBeVisible()
    await open('second')
    await expect(page.getByRole('button', { name: 'Share with other agents' })).toBeVisible()

    fake.setState(
      emptyState({
        sessions: [
          {
            id: 'terminal:2',
            agent: 'Plain terminal',
            name: 'second',
            folder: join(home, 'second'),
            status: 'working',
            asks: false,
            blind: false,
            seen: new Date().toISOString()
          }
        ]
      })
    )
    await expect(page.getByText('not yet shared')).toBeHidden()
    await expect(openName).toHaveText('second')
    await page.waitForTimeout(800)
    await expect(openName).toHaveText('second')
  } finally {
    await app.close()
    await fake.stop()
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
