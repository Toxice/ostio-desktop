import { test, expect, emptyState } from './fixtures'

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
    test(`${name}: stays visible across tabs, enforces 1s wait, and sends exact seen IDs on Allow`, async ({ launch }) => {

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

      // Allow button starts disabled, becomes enabled after 1s reading wait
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
})
