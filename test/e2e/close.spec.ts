import { test, expect, _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test('closes a session of the app, and only stops sharing one from elsewhere', async () => {
  const home = mkdtempSync(join(tmpdir(), 'ostio-e2e-close-'))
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
    const listed = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) })
    const close = page.getByRole('button', { name: 'Close session', exact: true })
    for (const name of ['first', 'second']) {
      mkdirSync(join(home, name))
      await page.getByRole('button', { name: /new session/i }).first().click()
      const dialog = page.getByRole('dialog', { name: 'New session' })
      await dialog.getByLabel('Agent').selectOption('terminal')
      await dialog.getByLabel('Folder').fill(join(home, name))
      await dialog.getByLabel('Session name').fill(name)
      await dialog.getByRole('button', { name: 'Create session' }).click()
      await expect(page.locator('.titlebar-session-name')).toHaveText(name)
    }

    await close.click()
    const question = page.getByRole('dialog', { name: 'Close second?' })
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(listed('second')).toBeVisible()
    await close.click()
    await question.getByRole('button', { name: 'Close session' }).click()
    await expect(question).toBeHidden()
    await expect(listed('second')).toHaveCount(0)
    await expect(listed('first')).toHaveAttribute('aria-current', 'true')
    await page.waitForTimeout(1500) // three polls
    await expect(listed('second')).toHaveCount(0)

    // From elsewhere: the app has no terminal of it.
    const outside = emptyState({
      sessions: [
        {
          id: 'claude:1',
          agent: 'Claude Code',
          name: 'outside',
          folder: home,
          status: 'idle',
          asks: false,
          blind: false,
          seen: new Date().toISOString()
        }
      ]
    })
    const stopQuestion = page.getByRole('dialog', { name: 'Stop sharing outside?' })
    fake.setState(outside)
    // It ends while the question is open, and is shared again: nobody asked a second time.
    await listed('outside').click()
    await page.getByRole('button', { name: 'Stop sharing' }).click()
    await expect(stopQuestion).toBeVisible()
    fake.setState(emptyState())
    await expect(stopQuestion).toBeHidden()
    fake.setState(outside)
    await expect(listed('outside')).toBeVisible()
    await expect(stopQuestion).toBeHidden()

    await listed('outside').click()
    await expect(close).toHaveCount(0)
    await page.getByRole('button', { name: 'Stop sharing' }).click()
    await stopQuestion.getByRole('button', { name: 'Stop sharing' }).click()
    await expect(listed('outside')).toHaveCount(0)
    expect(fake.calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
      '/api/sessions/claude%3A1'
    ])

    await listed('first').click()
    await close.click()
    await page.getByRole('dialog', { name: 'Close first?' }).getByRole('button', { name: 'Close session' }).click()
    await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible()
  } finally {
    await app.close()
    await fake.stop()
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})
