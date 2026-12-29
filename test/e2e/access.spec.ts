import { test, expect, _electron as electron } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startFakeEngine, emptyState } from '../fake-engine'

const appEntry = resolve(__dirname, '../../out/main/index.js')

function initGitRepoWithChange(dir: string): void {
  const git = (args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@e.com', ...args], {
      cwd: dir,
      stdio: 'ignore',
      windowsHide: true
    })
  git(['init'])
  writeFileSync(join(dir, 'index.ts'), 'export const x = 1\n', 'utf8')
  git(['add', '.'])
  git(['commit', '-m', 'init'])
  writeFileSync(join(dir, 'index.ts'), 'export const x = 2\n', 'utf8')
}

test.describe('WCAG 2.2 AA accessibility and keyboard-only flow', () => {
  test('passes axe with zero violations across screens in dark and light themes', async () => {
    const repoDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-axe-repo-'))
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-axe-state-'))
    const stateFile = join(stateDir, 'desktop-state.json')
    initGitRepoWithChange(repoDir)

    const fake = await startFakeEngine({
      initialState: emptyState({
        sessions: [
          {
            id: 'claude:1',
            agent: 'Claude Code',
            name: 'api_work',
            folder: repoDir,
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
            hour: 2,
            messages: [
              {
                id: 'm1',
                from: 'api_work',
                text: 'Ready for review.',
                at: '2026-12-29T10:00:00Z',
                state: 'read'
              },
              {
                id: 'm2',
                from: 'auth_fix',
                text: 'Which auth header does /sessions expect?',
                at: '2026-12-29T10:01:00Z',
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
        OSTIO_HUB_DIR: fake.dir,
        OSTIO_DESKTOP_STATE: stateFile,
        OSTIO_NO_AUTOSTART: '1'
      }
    })

    try {
      const page = await app.firstWindow()
      await expect(page.getByRole('heading', { name: 'auth_fix wants to message api_work' })).toBeVisible()

      for (const theme of ['dark', 'light'] as const) {
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t
        }, theme)

        const runAxe = () =>
          new AxeBuilder({ page })
            .setLegacyMode(true)
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze()

        // Messages + ApprovalCard
        await page.getByRole('tab', { name: 'Messages' }).click()
        const msgAudit = await runAxe()
        expect(msgAudit.violations, `${theme} Messages`).toEqual([])

        // Diff tab
        await page.getByRole('tab', { name: 'Diff' }).click()
        await expect(page.locator('.diff-pane')).toBeVisible()
        const diffAudit = await runAxe()
        expect(diffAudit.violations, `${theme} Diff`).toEqual([])

        // Settings dialog
        await page.getByRole('button', { name: 'Settings' }).click()
        await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
        const settingsAudit = await runAxe()
        expect(settingsAudit.violations, `${theme} Settings`).toEqual([])
        await page.keyboard.press('Escape')

        // Close question
        await page.getByRole('button', { name: 'Stop sharing' }).click()
        await expect(page.getByRole('dialog', { name: 'Stop sharing api_work?' })).toBeVisible()
        const closeAudit = await runAxe()
        expect(closeAudit.violations, `${theme} Close`).toEqual([])
        await page.keyboard.press('Escape')

        // Jump dialog
        await page.keyboard.press('ControlOrMeta+Shift+P')
        await expect(page.getByRole('dialog', { name: 'Jump' })).toBeVisible()
        const jumpAudit = await runAxe()
        expect(jumpAudit.violations, `${theme} Jump`).toEqual([])
        await page.keyboard.press('Escape')
      }
    } finally {
      await app.close()
      await fake.stop()
      rmSync(repoDir, { recursive: true, force: true })
      rmSync(stateDir, { recursive: true, force: true })
    }
  })

  test('completes full keyboard-only path and announces new waiting items without moving focus', async () => {
    const repoDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-kbd-repo-'))
    const stateDir = mkdtempSync(join(tmpdir(), 'ostio-e2e-kbd-state-'))
    const stateFile = join(stateDir, 'desktop-state.json')
    initGitRepoWithChange(repoDir)

    const initialState = emptyState({
      sessions: [
        {
          id: 'claude:1',
          agent: 'Claude Code',
          name: 'api_work',
          folder: repoDir,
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
              id: 'm1',
              from: 'auth_fix',
              text: 'Approve me by keyboard',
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
        if (call.path === '/api/talks/talk-1/allow') {
          fake.setState(
            emptyState({
              sessions: initialState.sessions,
              talks: [
                {
                  ...initialState.talks[0],
                  state: 'open',
                  messages: [{ ...initialState.talks[0].messages[0], state: 'waiting' }]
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

      // 1. Ctrl+Shift+U focuses heading (never Allow)
      await page.keyboard.press('ControlOrMeta+Shift+U')
      await expect(heading).toBeFocused()

      // 2. Wait 1s for reading guard, Tab to Allow, press Enter
      const allowBtn = page.getByRole('button', { name: 'Allow', exact: true })
      await expect(allowBtn).toBeEnabled({ timeout: 3000 })
      await allowBtn.focus()
      await page.keyboard.press('Enter')
      await expect(heading).toBeHidden({ timeout: 3000 })

      // 3. Ctrl+Shift+M focuses composer, type and press Enter to write
      await page.keyboard.press('ControlOrMeta+Shift+M')
      const composer = page.getByPlaceholder('Message both agents')
      await expect(composer).toBeFocused()
      await page.keyboard.type('Looks good from keyboard')
      await page.keyboard.press('Enter')

      await expect
        .poll(() => fake.calls.some((c) => c.path === '/api/talks/talk-1/write'))
        .toBe(true)

      // 4. New waiting item arrives -> polite aria-live updates WITHOUT moving focus from composer
      fake.setState(
        emptyState({
          sessions: initialState.sessions,
          talks: initialState.talks,
          requests: [
            {
              id: 'req-live',
              name: 'dana',
              said_name: 'dana',
              address: 'dana.example',
              back_invite: false,
              asked: '2026-12-29T10:05:00Z'
            }
          ]
        })
      )
      await expect(page.locator('[aria-live="polite"]')).toContainText('dana wants to connect', {
        timeout: 3000
      })
      await expect(composer).toBeFocused()

      // 5. Alt+3 opens Diff tab by keyboard
      await page.keyboard.press('Alt+3')
      await expect(page.locator('.diff-pane')).toBeVisible()
    } finally {
      await app.close()
      await fake.stop()
      rmSync(repoDir, { recursive: true, force: true })
      rmSync(stateDir, { recursive: true, force: true })
    }
  })
})
