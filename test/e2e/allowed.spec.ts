import { makeMessage, makeSession, makeTalk } from '../../src/shared/test-data'
import type { Talk } from '../../src/shared/types'
import { test, expect, emptyState, expectAccessible } from './fixtures'

const names = ['orders_api', 'orders_web', 'docs']
const state = (talks: Partial<Talk>[]) =>
  emptyState({
    sessions: names.map((name) => makeSession({ id: `claude:${name}`, name, status: 'idle', seen: new Date().toISOString() })),
    talks: talks.map((t, i) =>
      makeTalk({
        id: `t${i + 1}`,
        a: 'orders_api',
        b: names[i + 1],
        messages: [makeMessage({ id: `m${i}`, from: 'orders_api', at: new Date().toISOString() })],
        ...t
      })
    )
  })
const yes = { allowed: true, allowed_at: new Date().toISOString() }

test('lists what is allowed, takes one back, and asks each time for another', async ({ launch }) => {
  const { page, fake } = await launch({ initialState: state([yes, yes]) })
  await page.getByRole('button', { name: /^docs, / }).click()
  await page.getByRole('button', { name: 'Ask me each time' }).click()
  await expect(page.getByText('Every message waits for you')).toBeVisible()

  await page.getByRole('button', { name: 'Allowed conversations' }).click()
  const dialog = page.getByRole('dialog', { name: 'Allowed conversations' })
  await expect(dialog.getByText(/^Allowed today, \d\d:\d\d\. Ostio asks each time\.$/)).toBeVisible()
  const web = dialog.getByRole('listitem').filter({ hasText: 'orders_web' })
  await web.getByRole('button', { name: 'Take back' }).click()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expectAccessible(page)
  await web.getByRole('button', { name: 'Take back' }).click()
  await expect(web).toBeHidden()
  await expect(dialog.getByRole('status')).toContainText('The next message between orders_api and orders_web waits for you.')
  await expectAccessible(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Allowed conversations' })).toBeFocused()

  expect(fake.calls.filter((c) => c.method !== 'GET').map((c) => [c.path, c.body])).toEqual([
    ['/api/talks/t2/ask', { each_time: true }],
    ['/api/talks/t1/take_back', {}]
  ])
})

test('has neither button with a hub that cannot do it', async ({ launch }) => {
  const { page } = await launch({ initialState: state([{}, {}]) })
  await page.getByRole('button', { name: /^docs, / }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ask me each time' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Allowed conversations' })).toBeHidden()
})

test('keeps every button inside a small window, also enlarged', async ({ launch }) => {
  const { app, page } = await launch({ initialState: { ...state([{ ...yes, each_time: true }, yes]), hold: true } })
  await page.getByRole('button', { name: /^orders_web, / }).click()
  await expect(page.getByText('Every message waits for you')).toBeVisible()
  await expect(page.getByText('Messages on hold')).toBeVisible()
  for (const zoom of [1, 1.25, 1.5]) {
    await app.evaluate(({ BrowserWindow }, factor) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setSize(900, 600)
      win.webContents.setZoomFactor(factor)
    }, zoom)
    await page.waitForTimeout(300)
    for (const name of ['Allowed conversations', 'Release', 'Settings']) {
      const room = await page.getByRole('button', { name, exact: true }).evaluate((el) => {
        const box = el.getBoundingClientRect()
        return { left: box.left, free: window.innerWidth - box.right }
      })
      // The system draws its three buttons over the last 138 pixels
      expect(room.free, `${name} at ${zoom}`).toBeGreaterThanOrEqual(138)
      expect(room.left, `${name} at ${zoom}`).toBeGreaterThan(0)
    }
    // With the CLI on this computer there is one button more, "Deliver: during work"
    await page.evaluate(() => {
      const pause = document.querySelector('.talkbar-actions > :last-child')!
      if (document.querySelector('.talkbar-actions > [data-copy]')) return
      const copy = pause.cloneNode() as HTMLElement
      copy.dataset.copy = 'true'
      copy.textContent = 'Deliver: during work'
      pause.before(copy)
    })
    for (const name of ['Search messages', 'Deliver: during work', 'Stop asking', 'Pause']) {
      const button = page.getByRole('button', { name, exact: true })
      const inside = await button.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const main = el.closest('.main-area')!.getBoundingClientRect()
        return box.left >= main.left && box.right <= main.right
      })
      expect(inside, `${name} at ${zoom}`).toBe(true)
    }
  }
})
