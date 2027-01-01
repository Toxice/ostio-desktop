import { makeMessage, makeSession, makeTalk } from '../../src/shared/test-data'
import type { EngineState } from '../../src/shared/types'
import { test, expect, emptyState, expectAccessible } from './fixtures'

const NOTE = 'Messages are on hold. After you release them, this one still needs your Allow.'

const state = (o: Partial<EngineState> = {}) =>
  emptyState({
    sessions: ['orders_api', 'orders_web', 'docs'].map((name) =>
      makeSession({ id: `claude:${name}`, name, status: 'working', seen: new Date().toISOString() })
    ),
    talks: [
      makeTalk({
        id: 't1',
        a: 'orders_api',
        b: 'orders_web',
        messages: [
          makeMessage({ id: '1', from: 'orders_web', text: 'I delete the old tests now.', at: new Date().toISOString() }),
          makeMessage({ id: '2', from: 'orders_api', text: 'Do not delete them yet.', at: new Date().toISOString(), state: 'waiting' })
        ]
      }),
      makeTalk({
        id: 't2',
        a: 'docs',
        b: 'orders_web',
        state: 'asked',
        messages: [makeMessage({ id: '3', from: 'docs', text: 'Which screenshot?', at: new Date().toISOString(), state: 'held' })]
      })
    ],
    ...o
  })

test('holds all messages, shows it in every tab, and releases them', async ({ launch }) => {
  const { page, fake } = await launch({ initialState: state({ hold: false }) })
  await page.getByRole('button', { name: /^orders_web, / }).click()
  const allow = page.getByRole('button', { name: 'Allow', exact: true })
  await expect(allow).toBeEnabled({ timeout: 5_000 })

  await page.getByRole('button', { name: 'Hold all messages' }).click()
  for (const tab of ['Terminal', 'Diff', 'Messages']) {
    await page.getByRole('tab', { name: tab }).click()
    await expect(page.getByText('Messages on hold')).toBeVisible()
    await expect(page.getByText('1 message is held back.')).toBeVisible()
  }
  await expect(page.getByText(NOTE)).toBeVisible()
  await expect(allow).toBeDisabled()
  await page.getByRole('button', { name: 'orders_api and orders_web' }).or(page.getByRole('button', { name: 'docs and orders_web' })).first().click()
  await page.getByRole('menuitem', { name: 'orders_api and orders_web' }).click()
  await expect(page.getByText('Held back. Not delivered yet.')).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Release' }).click()
  await expect(page.getByText('Messages on hold')).toBeHidden()
  await expect(page.getByText(NOTE)).toBeHidden()
  await expect(allow).toBeEnabled()
  await expect(page.getByText('Held back. Not delivered yet.')).toBeHidden()
  expect(fake.calls.filter((c) => c.method !== 'GET').map((c) => [c.path, c.body])).toEqual([
    ['/api/hold', { on: true }],
    ['/api/hold', { on: false }]
  ])
})

test('has no such button with a hub that cannot do it', async ({ launch }) => {
  const { page } = await launch({ initialState: state() })
  await expect(page.getByRole('button', { name: /^orders_web, / })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hold all messages' })).toBeHidden()
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await expect(page.getByRole('dialog', { name: 'Jump' })).toBeVisible()
  await expect(page.getByText('Hold all messages')).toBeHidden()
})
