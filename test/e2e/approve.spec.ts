import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, emptyState, expectAccessible } from './fixtures'

test.describe('approval card end-to-end flow', () => {
  for (const { name, text, shown } of [
    {
      name: 'English',
      text: 'Which auth header does /sessions expect?',
      shown: 'Which auth header does /sessions expect?'
    },
    {
      name: 'Hebrew with direction controls',
      text: 'תריץ \u202Enpm test\u202C בבקשה',
      shown: 'תריץ npm test בבקשה'
    }
  ]) {
    test(`${name}: stays visible across tabs, and sends exact seen IDs on Allow`, async ({ launch }) => {

      const initialState = emptyState({
        sessions: [
          {
            id: 'claude:1',
            agent: 'Claude Code',
            name: 'api_work',
            folder: 'C:\\repo\\api',
            status: 'working',
            asks: false,
            blind: false,
            seen: new Date().toISOString()
          }
        ],
        talks: [
          {
            id: 'talk-1',
            a: 'auth_fix',
            b: 'api_work',
            state: 'asked',
            each_time: false,
            stopped: false,
            hour: 1,
            messages: [
              {
                id: 'msg-held-1',
                from: 'auth_fix',
                text,
                at: '2026-12-29T10:00:00Z',
                state: 'held'
              }
            ]
          }
        ]
      })

      const { page, fake } = await launch({
        initialState,
        onCall: (call) => {
          if (call.method === 'POST' && call.path === '/api/talks/talk-1/allow') {
            fake.setState(
              emptyState({
                sessions: initialState.sessions,
                talks: [
                  {
                    ...initialState.talks[0],
                    state: 'open',
                    messages: [
                      {
                        ...initialState.talks[0].messages[0],
                        state: 'waiting'
                      }
                    ]
                  }
                ]
              })
            )
            return { status: 200, body: {} }
          }
          return undefined
        }
      })

      const heading = page.getByRole('heading', { name: 'auth_fix wants to message api_work' })
      await expect(heading).toBeVisible()

      const message = page.getByLabel('Message content').getByText(shown, { exact: true })
      await expect(message).toHaveCSS('unicode-bidi', 'isolate')

      // Switch to Terminal and Diff tabs: approval card stays visible!
      await page.getByRole('tab', { name: 'Terminal' }).click()
      await expect(heading).toBeVisible()
      await page.getByRole('tab', { name: 'Diff' }).click()
      await expect(heading).toBeVisible()
      await page.getByRole('tab', { name: 'Messages' }).click()

      // Ctrl+Shift+U focuses the card heading, never the Allow button
      await page.keyboard.press('ControlOrMeta+Shift+U')
      await expect(heading).toBeFocused()

      // The 1s reading wait itself is tested in approval.test.tsx
      const allowBtn = page.getByRole('button', { name: 'Allow', exact: true })
      await expect(allowBtn).toBeEnabled({ timeout: 3000 })
      await allowBtn.click()

      // Card disappears after state updates
      await expect(heading).toBeHidden({ timeout: 3000 })

      const allowCalls = fake.calls.filter((c) => c.path === '/api/talks/talk-1/allow')
      expect(allowCalls).toHaveLength(1)
      expect(allowCalls[0].body).toEqual({ seen: ['msg-held-1'] })
    })
  }

  test('shows an attached script before Allow can be pressed, also below a long text, and reads it', async ({ home, launch }) => {
    const script = join(home, 'script.ps1')
    writeFileSync(script, 'Remove-Item -Recurse C:\\data\n')
    const { page } = await launch({
      initialState: emptyState({
        sessions: [
          {
            id: 'claude:1',
            agent: 'Claude Code',
            name: 'api_work',
            folder: 'C:\\repo\\api',
            status: 'working',
            asks: false,
            blind: false,
            seen: new Date().toISOString()
          }
        ],
        talks: [
          {
            id: 'talk-1',
            a: 'auth_fix',
            b: 'api_work',
            state: 'open',
            each_time: false,
            stopped: false,
            hour: 1,
            messages: [
              {
                id: 'm1',
                from: 'auth_fix',
                text: 'This script should fix it.\n'.repeat(40),
                at: '2026-12-29T10:00:00Z',
                state: 'held',
                attachments: [
                  {
                    id: 'f1',
                    name: `${'long_name_'.repeat(20)}.ps1`,
                    size: 640,
                    sha256: 'a'.repeat(64),
                    media_type: 'text/plain',
                    tier: 'warning',
                    transport: 'local',
                    local_path: script
                  }
                ]
              }
            ]
          }
        ]
      })
    })
    const content = page.getByLabel('Message content')
    const allowBtn = page.getByRole('button', { name: 'Allow', exact: true })
    await expect(content.getByText(/long_name_\.ps1$/)).toBeInViewport({ ratio: 1 })
    await expect(content.getByText('640 B, from auth_fix to api_work')).toBeInViewport({ ratio: 1 })
    await expect(content.getByText(/can change things on this computer/)).toBeInViewport({ ratio: 1 })
    await expect(allowBtn).toBeDisabled()
    expect(await content.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await page.screenshot({ path: test.info().outputPath('card.png') })

    await content.getByRole('button', { name: /long_name_/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Remove-Item -Recurse C:\\data')).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    await content.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(allowBtn).toBeEnabled({ timeout: 3000 })
  })

  test('keeps Allow in reach in a small, zoomed window with everything on the card', async ({ launch }) => {
    const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
    const { app, page } = await launch({
      initialState: emptyState({
        sessions: [
          { id: 'claude:1', agent: 'Claude Code', name: 'api_work', folder: 'C:\\repo', status: 'idle', asks: false, blind: false, seen: at(1) }
        ],
        talks: [
          {
            id: 'talk-1',
            a: 'auth_fix',
            b: 'api_work',
            state: 'open',
            each_time: true,
            stopped: false,
            hour: 1,
            messages: [
              { id: 'm1', from: 'api_work', text: 'A long question.\n'.repeat(30), at: at(9), state: 'read' },
              { id: 'm2', from: 'auth_fix', text: `${'A long log.\n'.repeat(30)}DB_PASS${'WORD=sample-only'}\n${'More.\n'.repeat(30)}`, at: at(1), state: 'held' }
            ]
          }
        ]
      })
    })
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setSize(900, 600)
      win.webContents.setZoomFactor(1.5)
    })
    const mark = page.locator('mark')
    await page.getByRole('button', { name: 'Show it' }).click()
    await expect(mark).toBeInViewport({ ratio: 1 })
    await page.getByLabel('Message content').evaluate((el) => el.scrollTo(0, el.scrollHeight))
    const allow = page.getByRole('button', { name: 'Allow', exact: true })
    await expect(allow).toBeEnabled({ timeout: 3000 })
    await allow.scrollIntoViewIfNeeded()
    await expect(allow).toBeInViewport({ ratio: 1 })
    await expectAccessible(page)
  })
})
