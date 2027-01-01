import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, emptyState } from './fixtures'
import { makeSession } from '../../src/shared/test-data'

test('sharing one session leaves the others alone and keeps it open', async ({ home, launch }) => {
  const { page, fake } = await launch()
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
        makeSession({
          id: 'terminal:2',
          agent: 'Plain terminal',
          name: 'second',
          folder: join(home, 'second'),
          status: 'working',
          seen: new Date().toISOString()
        })
      ]
    })
  )
  await expect(page.getByText('not yet shared')).toBeHidden()
  await expect(openName).toHaveText('second')
  await page.waitForTimeout(800)
  await expect(openName).toHaveText('second')
})
