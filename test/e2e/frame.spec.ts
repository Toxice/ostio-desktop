import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

test.describe('window frame responsive layout', () => {
  test('hides shortcut hints below 1100px and keeps long names on one line with ellipsis and tooltip', async () => {
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-state-'))
    const stateFile = join(stateDir, 'desktop-state.json')
    const longName = 'very_long_session_name_that_should_truncate_cleanly_in_the_session_rail'

    const fake = await startFakeEngine({
      initialState: emptyState({
        sessions: [
          {
            id: 'claude:1',
            agent: 'Claude Code',
            name: longName,
            folder: 'C:\\workspace\\my-project-folder',
            status: 'working',
            asks: false,
            blind: false,
            seen: new Date().toISOString()
          }
        ]
      })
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
      await page.waitForSelector('.session-row-name')

      // Check at 1140x700: shortcut hint visible
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].setSize(1140, 700)
      })
      await page.waitForTimeout(100)

      const wideMetrics = await page.evaluate(() => {
        const hint = document.querySelector('.shortcut-hint') as HTMLElement | null
        const nameEl = document.querySelector('.session-row-name') as HTMLElement | null
        return {
          hintDisplay: hint ? getComputedStyle(hint).display : null,
          nameWhiteSpace: nameEl ? getComputedStyle(nameEl).whiteSpace : null,
          nameOverflow: nameEl ? getComputedStyle(nameEl).textOverflow : null,
          nameTitle: nameEl?.getAttribute('title') ?? null,
          nameHeight: nameEl ? nameEl.getBoundingClientRect().height : 0
        }
      })

      expect(wideMetrics.hintDisplay).not.toBe('none')
      expect(wideMetrics.nameWhiteSpace).toBe('nowrap')
      expect(wideMetrics.nameOverflow).toBe('ellipsis')
      expect(wideMetrics.nameTitle).toBe(longName)
      expect(wideMetrics.nameHeight).toBeLessThanOrEqual(24)

      // Check at 900x600: shortcut hint hidden, single line preserved
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].setSize(900, 600)
      })
      await page.waitForTimeout(100)

      const narrowMetrics = await page.evaluate(() => {
        const hint = document.querySelector('.shortcut-hint') as HTMLElement | null
        const nameEl = document.querySelector('.session-row-name') as HTMLElement | null
        return {
          hintDisplay: hint ? getComputedStyle(hint).display : null,
          nameHeight: nameEl ? nameEl.getBoundingClientRect().height : 0
        }
      })

      expect(narrowMetrics.hintDisplay).toBe('none')
      expect(narrowMetrics.nameHeight).toBeLessThanOrEqual(24)
    } finally {
      await app.close()
      await fake.stop()
      rmSync(stateDir, { recursive: true, force: true })
    }
  })
})
