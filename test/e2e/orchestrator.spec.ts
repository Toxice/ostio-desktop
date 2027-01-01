import type { Page } from '@playwright/test'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeMessage, makeSession, makeTalk } from '../../src/shared/test-data'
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

test('stops the conversations of the orchestrator, and only those, until they go on', async ({ home, launch }) => {
  const bin = join(home, 'bin')
  fakeClaude(bin)
  const paused = new Set<string>()
  const talk = (id: string, a: string, b: string, state: 'read' | 'held') =>
    makeTalk({
      id,
      a,
      b,
      state: paused.has(id) ? 'paused' : state === 'held' ? 'asked' : 'open',
      stopped: paused.has(id),
      messages: [makeMessage({ id: `m-${id}`, from: a, text: `Task for ${b}`, at: new Date().toISOString(), state })]
    })
  const seen = new Date(Date.now() + 60_000).toISOString()
  const state = () =>
    emptyState({
      sessions: ['shop_lead', 'orders_api', 'orders_web', 'docs'].map((name) =>
        makeSession({ id: `claude:${name}`, name, folder: join(home, name), status: 'idle', seen })
      ),
      talks: [
        talk('t-api', 'shop_lead', 'orders_api', 'read'),
        talk('t-docs', 'shop_lead', 'docs', 'held'),
        talk('t-other', 'orders_api', 'orders_web', 'read')
      ]
    })
  const { app, page, fake } = await launch({
    bin,
    onCall: ({ path }) => {
      const [, id, op] = /talks\/([^/]+)\/(pause|go_on)$/.exec(path) ?? []
      if (!id) return
      if (op === 'pause') paused.add(id)
      else paused.delete(id)
      fake.setState(state())
    }
  })
  await create(page, 'shop_lead', join(home, 'shop_lead'))
  fake.setState(state())
  await page.getByRole('button', { name: 'Make orchestrator' }).click()

  await page.getByRole('button', { name: 'Stop this plan' }).click()
  await expect(page.getByText('The 2 conversations of shop_lead are paused.')).toBeVisible()
  await expect(page.getByText(/^This plan is stopped\./)).toBeVisible()
  const allow = page.getByRole('button', { name: 'Allow', exact: true })
  await expect(allow).toBeDisabled()
  await expectAccessible(page)
  expect([...paused].sort()).toEqual(['t-api', 't-docs'])

  // Every button stays in the window at its smallest size
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 600))
  // The system font is wider on some computers
  await page.evaluate(() => document.styleSheets[0].insertRule('.ui-button, .ui-tab { letter-spacing: 0.4px !important }'))
  for (const name of ['Orchestrator', 'Let it go on', 'Close session', 'Tell shop_lead']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }

  await page.getByRole('button', { name: 'Let it go on' }).click()
  await expect(page.getByText('The 2 conversations of shop_lead are paused.')).toBeHidden()
  await expect(allow).toBeEnabled({ timeout: 3000 }) // and still asked for
  expect([...paused]).toEqual([])
  expect(fake.calls.filter((c) => /allow|each/.test(c.path))).toEqual([])
})
