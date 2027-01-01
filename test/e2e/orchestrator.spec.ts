import type { Page } from '@playwright/test'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeSession } from '../../src/shared/test-data'
import { test, expect, emptyState, expectAccessible } from './fixtures'

/** Stands in for Claude Code: says each line that Enter ends. */
function fakeClaude(bin: string): void {
  mkdirSync(bin)
  writeFileSync(
    join(bin, 'agent.js'),
    `process.stdin.setRawMode(true)
let text = ''
process.stdin.on('data', (d) => {
  if (String(d) === '\\r') { console.log('GOT <' + text + '>'); text = '' } else text += d
})
console.log('agent ready')
`
  )
  const windows = process.platform === 'win32'
  const command = join(bin, windows ? 'claude.cmd' : 'claude')
  writeFileSync(command, windows ? '@node "%~dp0agent.js"\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/agent.js"\n')
  chmodSync(command, 0o755)
}

async function create(page: Page, name: string, folder: string): Promise<void> {
  mkdirSync(folder)
  await page.getByRole('button', { name: /new session/i }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New session' })
  await dialog.getByLabel('Agent').selectOption('claude')
  await dialog.getByLabel('Folder').fill(folder)
  await dialog.getByLabel('Session name').fill(name)
  await expect(async () => {
    const button = dialog.getByRole('button', { name: /^(Create session|Create without connecting)$/ }).first()
    if (await button.isVisible()) await button.click({ timeout: 500 })
    await expect(dialog).toBeHidden({ timeout: 500 })
  }).toPass({ timeout: 15_000 })
  await expect(page.locator('.titlebar-session-name')).toHaveText(name)
}

const open = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) }).click()

test('makes one session the orchestrator, moves the flag, and waits for the end of a turn', async ({ home, launch }) => {
  const bin = join(home, 'bin')
  fakeClaude(bin)
  const { page, fake } = await launch({ bin })
  const names = ['shop_lead', 'orders_api']
  for (const name of names) await create(page, name, join(home, name))
  const flag = page.getByRole('button', { name: 'Make orchestrator' })
  await expect(flag).toBeHidden() // not shared yet

  const share = (apiStatus: string) =>
    fake.setState(
      emptyState({
        sessions: names.map((name) =>
          makeSession({
            id: `claude:${name}`,
            name,
            folder: join(home, name),
            status: name === 'orders_api' ? apiStatus : 'idle',
            seen: new Date(Date.now() + 1000).toISOString()
          })
        )
      })
    )
  share('working')
  await open(page, 'shop_lead')
  await flag.click()
  const termHost = page.locator('[data-terminal-host="true"]')
  await expect(termHost).toContainText('GOT </orchestrate>')
  await expect(page.getByText('This is the orchestrator.')).toBeVisible()
  await expect(page.getByText(/can write to each other/)).toBeHidden()
  await expect(page.getByRole('button', { name: /^shop_lead, Claude Code, Orchestrator, / })).toBeVisible()
  await expectAccessible(page)

  await open(page, 'orders_api')
  await flag.press('Enter') // it is greyed out, and says why
  await expect(page.getByText('orders_api is in the middle of its work.')).toBeVisible()
  await expectAccessible(page)
  share('idle')
  await expect(page.getByText('orders_api is in the middle of its work.')).toBeHidden({ timeout: 5_000 })
  await flag.click()
  await expect(page.getByText('orders_api is the orchestrator now.')).toBeVisible()
  await expect(page.locator('.lead-mark')).toHaveCount(1)
  expect(fake.calls.filter((c) => c.method !== 'GET')).toEqual([])
})
