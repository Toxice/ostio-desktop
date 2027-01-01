import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test, expect, emptyState, expectAccessible } from './fixtures'
import { makeMessage, makeSession, makeTalk } from '../../src/shared/test-data'

const shotsDir = resolve(__dirname, '../../test-results/looks')

test.describe('looks, scaling, and typing while messages stream in', () => {
  test('no wrapped tab labels at 900x600 and 1280x800, composer visible at 100%/125%/150%, and typing keeps every letter', async ({ launch }) => {
    mkdirSync(shotsDir, { recursive: true })

    const initialMessages = Array.from({ length: 101 }, (_, i) => makeMessage({
      id: `m${i + 1}`,
      from: i % 2 === 0 ? 'api_work' : 'landing_page',
      text: `Message ${i + 1}: tests pass on branch feat/live-sessions.`,
      at: '2026-12-29T10:00:00Z',
      state: 'read'
    }))

    const { app, page, fake } = await launch({
      initialState: emptyState({
        sessions: [
          makeSession({
            id: 'claude:1',
            name: 'api_work',
            folder: 'C:\\repo\\api',
            status: 'working',
            seen: new Date().toISOString()
          }),
          makeSession({
            id: 'codex:2',
            agent: 'Codex CLI',
            name: 'db_schema',
            folder: 'C:\\repo\\db',
            status: 'idle',
            blind: true,
            seen: new Date(Date.now() - 12 * 60_000).toISOString()
          })
        ],
        talks: [
          makeTalk({
            id: 'talk-1',
            a: 'landing_page',
            b: 'api_work',
            state: 'open',
            hour: 100,
            messages: [
              ...initialMessages,
              makeMessage({
                id: 'm-held',
                from: 'auth_fix',
                text: 'Which auth header does /sessions expect?',
                at: '2026-12-29T10:05:00Z',
                state: 'held'
              })
            ]
          })
        ]
      })
    })

    await expect(page.getByText('Showing the latest 100 messages')).toBeVisible()

    for (const theme of ['dark', 'light'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t
      }, theme)

      for (const [w, h] of [
        [900, 600],
        [1280, 800]
      ] as const) {
        await app.evaluate(
          ({ BrowserWindow }, dims) => {
            const win = BrowserWindow.getAllWindows()[0]
            win.setSize(dims.w, dims.h)
            win.webContents.setZoomFactor(1)
          },
          { w, h }
        )
        await page.waitForTimeout(100)
        await page.screenshot({ path: join(shotsDir, `${theme}-${w}x${h}.png`) })

        const tabHeights = await page.evaluate(() =>
          Array.from(document.querySelectorAll('.ui-tab')).map((el) =>
            Math.round(el.getBoundingClientRect().height)
          )
        )
        expect(tabHeights).toHaveLength(3)
        for (const th of tabHeights) {
          expect(th).toBeLessThanOrEqual(42)
        }
      }
    }

    const composer = page.getByPlaceholder('Message both agents')
    for (const zoom of [1, 1.25, 1.5]) {
      await app.evaluate(
        ({ BrowserWindow }, z) => {
          const win = BrowserWindow.getAllWindows()[0]
          win.setSize(1280, 800)
          win.webContents.setZoomFactor(z)
        },
        zoom
      )
      await page.waitForTimeout(80)
      await expect(composer, `composer at ${zoom * 100}%`).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: join(shotsDir, `scale-${Math.round(zoom * 100)}.png`) })
    }

    // Stream a message every 100ms while typing into composer at 100% zoom
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1)
    })
    await composer.click()

    let counter = 102
    const stream = setInterval(() => {
      counter++
      fake.setState(
        emptyState({
          sessions: [
            makeSession({
              id: 'claude:1',
              name: 'api_work',
              folder: 'C:\\repo\\api',
              status: 'working',
              seen: new Date().toISOString()
            })
          ],
          talks: [
            makeTalk({
              id: 'talk-1',
              a: 'landing_page',
              b: 'api_work',
              state: 'open',
              hour: counter,
              messages: [
                ...initialMessages.slice(1),
                makeMessage({
                  id: `m${counter}`,
                  from: 'landing_page',
                  text: `Streamed ${counter}`,
                  at: '2026-12-29T10:06:00Z',
                  state: 'read'
                })
              ]
            })
          ]
        })
      )
    }, 100)

    try {
      await page.keyboard.type('Typing smoothly while messages stream in', { delay: 10 })
    } finally {
      clearInterval(stream)
    }

    await expect(composer).toHaveValue('Typing smoothly while messages stream in')
  })

  test('reaches the oldest message, and finds one in another conversation', async ({ launch }) => {
    const session = (id: string, name: string) => makeSession({
      id,
      name,
      folder: `C:\\repo\\${name}`,
      status: 'idle',
      seen: new Date().toISOString()
    })
    const talk = (id: string, a: string, b: string, count: number, text: (i: number) => string) => makeTalk({
      id,
      a,
      b,
      state: 'open',
      messages: Array.from({ length: count }, (_, i) => makeMessage({
        id: `${id}-${i}`,
        from: i % 2 ? a : b,
        text: text(i),
        at: new Date(Date.now() - (count - i) * 60_000).toISOString(),
        state: 'read'
      }))
    })
    const long = (count: number) => talk('t1', 'orders_api', 'orders_web', count, (i) => `Message ${i}.`)
    const other = talk('t2', 'docs', 'mobile', 150, (i) => (i === 20 ? 'Let us agree on one date format.' : `Other ${i}.`))
    const sessions = [session('1', 'orders_api'), session('2', 'orders_web'), session('3', 'docs'), session('4', 'mobile')]
    const { page, fake } = await launch({ initialState: emptyState({ sessions, talks: [long(140), other] }) })

    const list = page.getByRole('region', { name: 'Messages' })
    const top = (text: string) => list.getByText(text, { exact: true }).evaluate((el) => el.getBoundingClientRect().top)
    await expect(list.getByText('Message 139.', { exact: true })).toBeInViewport()

    // Further up, a new message moves nothing
    await list.evaluate((el) => el.scrollTo(0, 200))
    const before = await top('Message 45.')
    fake.setState(emptyState({ sessions, talks: [long(141), other] }))
    await expect(list.getByText('Message 140.', { exact: true })).toBeAttached({ timeout: 8_000 })
    expect(Math.abs((await top('Message 45.')) - before)).toBeLessThan(2)

    // Older messages come in above what the user looks at
    await list.evaluate((el) => el.scrollTo(0, 0))
    const first = await top('Message 40.')
    await page.getByRole('button', { name: 'Show older messages' }).click()
    await expect(list.getByText('Message 0.', { exact: true })).toBeAttached()
    expect(Math.abs((await top('Message 40.')) - first)).toBeLessThan(80)
    await list.evaluate((el) => el.scrollTo(0, 0))
    await expect(list.getByText('This is the beginning. Messages are kept for 7 days.')).toBeInViewport()

    await page.getByRole('button', { name: 'Search messages' }).click()
    await page.keyboard.type('DATE format')
    await expect(page.getByText('1 message, newest first')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: /mobile to docs/ }).click()
    await expect(list.getByText('Let us agree on one date format.')).toBeInViewport({ ratio: 1 })
    await expectAccessible(page)
  })

  test('says why a message has not arrived, and that a read one has no reply yet', async ({ launch }) => {
    const ask = (state: string) =>
      makeMessage({ id: 'm1', from: 'orders_api', text: 'Which date format?', at: new Date().toISOString(), state })
    // Not read yet: a read answer gets the same line under itself
    const answer = makeMessage({ id: 'm2', from: 'orders_web', text: 'ISO, please.', at: new Date().toISOString(), state: 'waiting' })
    const state = (web: string | null, messages: ReturnType<typeof ask>[]) =>
      emptyState({
        sessions: [
          ['orders_api', 'idle'],
          ['orders_web', web]
        ].flatMap(([name, status]) =>
          name && status ? [makeSession({ id: `claude:${name}`, name, status, seen: new Date().toISOString() })] : []
        ),
        talks: [makeTalk({ a: 'orders_api', b: 'orders_web', messages })]
      })
    const { page, fake } = await launch({ initialState: state('away', [ask('waiting')]) })
    const list = page.getByRole('region', { name: 'Messages' })
    await expect(list.getByText('Not delivered yet: orders_web is away. It may have ended.')).toBeVisible()
    await expectAccessible(page)

    fake.setState(state(null, [ask('waiting')]))
    await expect(list.getByText('Not delivered: orders_web has ended.')).toBeVisible({ timeout: 8_000 })

    fake.setState(state('idle', [{ ...ask('read'), read_at: new Date().toISOString() }]))
    const noReply = list.getByText(/^Read at \d\d:\d\d\. No reply yet\. Both agents are idle\.$/)
    await expect(noReply).toBeVisible({ timeout: 8_000 })
    await expect(list.getByText(/Not delivered/)).toHaveCount(0)
    await list.getByRole('button', { name: 'Open orders_web' }).click()
    await expect(page.locator('.titlebar-session-name')).toHaveText('orders_web')
    await expect(page.getByRole('tab', { name: 'Terminal' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: 'Messages' }).click()

    fake.setState(state('idle', [ask('read'), answer]))
    await expect(list.getByText('ISO, please.')).toBeVisible({ timeout: 8_000 })
    await expect(noReply).toHaveCount(0)
  })

  test('lists what happened while the window had no focus, and opens a message from it', async ({ launch }) => {
    const state = (status: string, count: number) =>
      emptyState({
        sessions: ['orders_api', 'orders_web'].map((name) => makeSession({
          id: `claude:${name}`,
          name,
          folder: `C:\\repo\\${name}`,
          status: name === 'orders_api' ? status : 'idle',
          seen: new Date().toISOString()
        })),
        talks: [
          makeTalk({
            id: 't1',
            a: 'orders_api',
            b: 'orders_web',
            state: 'open',
            messages: Array.from({ length: count }, (_, i) => makeMessage({
              id: `m${i}`,
              from: 'orders_api',
              text: `Message ${i}.`,
              at: new Date().toISOString(),
              state: 'read'
            }))
          })
        ]
      })
    const { page, fake } = await launch({ initialState: state('working', 1) })
    await expect(page.getByText('Message 0.')).toBeVisible()
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('blur'))
    })
    fake.setState(state('idle', 2))
    await expect(page.getByText('Message 1.')).toBeVisible({ timeout: 8_000 })
    await page.evaluate(() => {
      const real = Date.now
      Date.now = () => real() + 6 * 60_000
      window.dispatchEvent(new Event('focus'))
    })
    const list = page.getByRole('region', { name: 'While you were away' })
    await expect(list.getByRole('button')).toHaveCount(3) // hide, the message, and who finished
    await expect(list.getByText('Finished.')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('tab', { name: 'Diff' }).click()
    await list.getByRole('button', { name: /orders_api to orders_web/ }).click()
    await expect(page.locator('.message-row[data-found="true"]')).toContainText('Message 1.')
    await list.getByRole('button', { name: 'Hide the list' }).click()
    await expect(list).toBeHidden()
  })
})
