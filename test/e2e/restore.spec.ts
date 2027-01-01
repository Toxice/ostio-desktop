import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, expectAccessible } from './fixtures'

test('brings the sessions of the last time back, and names a folder that is gone', async ({ home, launch }) => {
  const names = ['first', 'second', 'third']
  const { page, again } = await launch()
  await expect(page.getByRole('heading', { name: 'No sessions yet' })).toBeVisible()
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

  const next = await again()
  rmSync(join(home, 'third'), { recursive: true, maxRetries: 10, retryDelay: 200 })
  await next.page.reload() // the folder went after the app had looked
  await expect(next.page.getByRole('checkbox')).toHaveCount(3)
  await expectAccessible(next.page)
  await next.page.getByRole('button', { name: 'Bring back 3 sessions' }).click()

  await expect(next.page.getByText('third was not brought back.')).toBeVisible()
  await expect(next.page.locator('.session-row-name')).toHaveText(['first', 'second'])
  await expectAccessible(next.page)
  const termHost = next.page.locator('[data-terminal-host="true"]')
  await termHost.click()
  await next.page.keyboard.type('echo "IN_$(Split-Path -Leaf (pwd))_$(basename "$PWD")"')
  await next.page.keyboard.press('Enter')
  await expect(termHost).toContainText(/IN_first|_first/, { timeout: 10_000 })
  expect(next.fake.calls.filter((c) => c.method !== 'GET')).toEqual([]) // nothing is shared

  await next.page.getByRole('button', { name: 'Choose another folder' }).click()
  const dialog = next.page.getByRole('dialog', { name: 'New session' })
  await expect(dialog.getByLabel('Session name')).toHaveValue('third')
  await expect(dialog.getByLabel('Agent')).toHaveValue('terminal')
})
