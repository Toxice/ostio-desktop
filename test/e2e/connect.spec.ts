import AxeBuilder from '@axe-core/playwright'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test, expect } from './fixtures'

const ext = process.platform === 'win32' ? '.exe' : ''

function hasGo(): boolean {
  try {
    execFileSync('go', ['version'], { stdio: 'ignore', windowsHide: true })
    return true
  } catch {
    return false
  }
}

test('connects an agent from New session, and disconnects it in Settings', async ({ home, launch }) => {
  test.skip(!hasGo(), 'needs Go to build the fake ostio')
  test.setTimeout(90_000)
  const fakes = join(home, 'fakes')
  mkdirSync(fakes)
  const ostio = join(fakes, `ostio${ext}`)
  execFileSync('go', ['build', '-o', ostio, 'main.go'], { cwd: resolve(__dirname, '../fake-ostio'), windowsHide: true })
  copyFileSync(ostio, join(fakes, `claude${ext}`))
  const state = join(home, 'state')
  writeFileSync(state, 'broken')

  const { page } = await launch({ bin: fakes, env: { OSTIO_CLI: ostio, OSTIO_FAKE_STATE: state } })
  const axe = async (what: string) =>
    expect(
      (
        await new AxeBuilder({ page })
          .setLegacyMode(true)
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
      what
    ).toEqual([])

  await page.getByRole('button', { name: /new session/i }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New session' })
  await dialog.getByLabel('Agent').selectOption('claude')
  await dialog.getByLabel('Folder').fill(home)
  await dialog.getByLabel('Session name').fill('api_work')
  await expect(dialog.getByText('Claude Code is not connected to Ostio yet.')).toBeVisible()
  await axe('New session, not connected')

  // The first try fails: nothing is created.
  await dialog.getByRole('button', { name: 'Connect and create' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Claude Code could not be connected.')
  await expect(page.locator('.titlebar-session-name')).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Connect and create' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.titlebar-session-name')).toHaveText('api_work')
  expect(readFileSync(state, 'utf8')).toBe('on')

  await page.getByRole('button', { name: 'Settings' }).click()
  const agent = page.getByRole('listitem', { name: 'Claude Code' })
  await expect(agent).toContainText('Connected')
  await axe('Settings with an agent')
  await agent.getByRole('button', { name: 'Disconnect' }).click()
  await expect(agent).toContainText('Its sessions can no longer exchange messages.')
  await agent.getByRole('button', { name: 'Disconnect' }).click()
  await expect(agent).toContainText('Not connected')
  expect(readFileSync(state, 'utf8')).toBe('off')
})
