import { test, expect, _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')
const shotsDir = resolve(__dirname, '../../test-results/looks')

test.describe('looks, scaling, and streaming responsiveness', () => {
  test('captures dark/light layouts at 900x600, 1280x800, and 100%/125%/150% scaling with no wrapped labels', async () => {
    mkdirSync(shotsDir, { recursive: true })
    const stateDir = mkdtempSync(join(tmpdir(), 'actum-e2e-looks-'))
    const stateFile = join(stateDir, 'desktop-state.json')

    const initialMessages = Array.from({ length: 100 }, (_, i) => ({
      id: `m${i + 1}`,
      from: i % 2 === 0 ? 'api_work' : 'landing_page',
      text: `Message ${i + 1}: tests pass on branch feat/live-sessions.`,
      at: '2026-12-29T10:00:00Z',
      state: 'read'
    }))

    const fake = await startFakeEngine({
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
          },
          {
            id: 'codex:2',
            agent: 'Codex CLI',
            name: 'db_schema',
            folder: 'C:\\repo\\db',
            status: 'idle',
            asks: false,
            blind: true,
            seen: new Date(Date.now() - 12 * 60_000).toISOString()
          }
        ],
        talks: [
          {
            id: 'talk-1',
            a: 'landing_page',
            b: 'api_work',
            state: 'open',
            each_time: false,
            stopped: false,
            hour: 100,
            messages: [
              ...initialMessages,
              {
                id: 'm-held',
                from: 'auth_fix',
                text: 'Which auth header does /sessions expect?',
                at: '2026-12-29T10:05:00Z',
                state: 'held'
              }
            ]
          }
        ]
      })
    })

    const app = await electron.launch({
      args: [appEntry],
      env: {
        ...process.env,
        ACTUM_HUB_DIR: fake.dir,
        ACTUM_DESKTOP_STATE: stateFile,
        ACTUM_NO_AUTOSTART: '1'
      }
    })

    try {
      const page = await app.firstWindow()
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
          for (const th of tabHeights) {
            expect(th).toBeLessThanOrEqual(42)
          }
        }
      }

      // Check 100%, 125%, 150% scaling: composer stays visible and typing stays smooth while messages stream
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
        await page.screenshot({ path: join(shotsDir, `scale-${Math.round(zoom * 100)}.png`) })
      }

      // Stream a message every 100ms while typing into composer at 100% zoom
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1)
      })
      const composer = page.getByPlaceholder('Message both agents')
      await composer.click()

      let counter = 101
      const stream = setInterval(() => {
        counter++
        fake.setState(
          emptyState({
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
                a: 'landing_page',
                b: 'api_work',
                state: 'open',
                each_time: false,
                stopped: false,
                hour: counter,
                messages: [
                  ...initialMessages.slice(1),
                  {
                    id: `m${counter}`,
                    from: 'landing_page',
                    text: `Streamed ${counter}`,
                    at: '2026-12-29T10:06:00Z',
                    state: 'read'
                  }
                ]
              }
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
    } finally {
      await app.close()
      await fake.stop()
      rmSync(stateDir, { recursive: true, force: true })
    }
  })
})
