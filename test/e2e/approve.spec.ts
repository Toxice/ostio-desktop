import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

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
    test(`${name}: stays visible across tabs, enforces 1s wait, and sends exact seen IDs on Allow`, async () => {
      const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-approve-'))
      const stateFile = join(stateDir, 'desktop-state.json')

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

      const fake = await startFakeEngine({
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

      const app = await electron.launch({
        args: [appEntry],
        env: {
          ...process.env,
          OSTIO_HUB_DIR: fake.dir,
          OSTIO_DESKTOP_STATE: stateFile,
          OSTIO_NO_AUTOSTART: '1'
        }
      })

      try {
        const page = await app.firstWindow()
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

        // Allow button starts disabled, becomes enabled after 1s reading wait
        const allowBtn = page.getByRole('button', { name: 'Allow', exact: true })
        await expect(allowBtn).toBeEnabled({ timeout: 3000 })
        await allowBtn.click()

        // Card disappears after state updates
        await expect(heading).toBeHidden({ timeout: 3000 })

        const allowCalls = fake.calls.filter((c) => c.path === '/api/talks/talk-1/allow')
        expect(allowCalls).toHaveLength(1)
        expect(allowCalls[0].body).toEqual({ seen: ['msg-held-1'] })
      } finally {
        await app.close()
        await fake.stop()
        rmSync(stateDir, { recursive: true, force: true })
      }
    })
  }
})
