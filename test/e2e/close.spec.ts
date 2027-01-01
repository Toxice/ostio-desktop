import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, emptyState } from './fixtures'
import { makeSession } from '../../src/shared/test-data'

test('closes a session of the app, and only stops sharing one from elsewhere', async ({ home, launch }) => {
  const { page, fake } = await launch()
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
      makeSession({
        id: 'claude:1',
        name: 'outside',
        folder: home,
        status: 'idle',
        seen: new Date().toISOString()
      })
    ]
  })
  const stopQuestion = page.getByRole('dialog', { name: 'Stop sharing outside?' })
  fake.setState(outside)
  // It ends while the question is open, and is shared again: nobody asked a second time.
  await listed('outside').click()
  await page.getByRole('button', { name: 'Stop sharing', exact: true }).click()
  await expect(stopQuestion).toBeVisible()
  fake.setState(emptyState())
  await expect(stopQuestion).toBeHidden()
  fake.setState(outside)
  await expect(listed('outside')).toBeVisible()
  await expect(stopQuestion).toBeHidden()

  await listed('outside').click()
  await expect(close).toHaveCount(0)
  await page.getByRole('button', { name: 'Stop sharing', exact: true }).click()
  await stopQuestion.getByRole('button', { name: 'Stop sharing' }).click()
  await expect(listed('outside')).toHaveCount(0)
  expect(fake.calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
    '/api/sessions/claude%3A1'
  ])

  await listed('first').click()
  await page.getByRole('button', { name: 'Close first' }).click()
  await page.getByRole('dialog', { name: 'Close first?' }).getByRole('button', { name: 'Close session' }).click()
  await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible()
})
