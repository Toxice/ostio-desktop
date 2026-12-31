import { expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { basename, delimiter, join, resolve } from 'node:path'
import { killProcessTree } from '../../src/main/kill'
import { resolveOnPath } from '../../src/main/terminals'
import { mayRun, question } from './screen'

const root = resolve(__dirname, '../..')
const windows = process.platform === 'win32'
/**
 * Always the same small Git repository, away from any project: Claude Code trusts a whole repository, and remembers it.
 * So this one folder is all that a test ever asks an agent to trust.
 */
const WORK = join(tmpdir(), 'ostio-agent-tests')

export type AgentId = 'claude' | 'antigravity'

interface Agent {
  name: string
  command: string
  /** Only for this one start: a small model, ask before commands, nothing of the user's own setup where it can be left out. */
  args: (home: string) => string[]
}

const AGENTS: Record<AgentId, Agent> = {
  claude: {
    name: 'Claude Code',
    command: 'claude',
    args: (home) => [
      ...['--model', process.env['OSTIO_TEST_CLAUDE_MODEL'] ?? 'haiku'],
      ...['--permission-mode', 'manual', '--setting-sources', 'project', '--strict-mcp-config'],
      ...['--plugin-dir', join(home, 'claude-plugin'), '--settings', claudeSettings(home)]
    ]
  },
  antigravity: {
    name: 'Antigravity',
    command: 'agy',
    // Without --no-server its commands run in a server that may know the user's own hub.
    // In its usual mode it runs commands without asking, in a sandbox that cannot read the CLI of a development build.
    args: (home) => [
      ...['--no-server', '--effort', 'low', '--mode', 'accept-edits', '--settings', agySettings(home)]
    ]
  }
}

const claudeSettings = (home: string) => join(home, 'claude-settings.json')
const agySettings = (home: string) => join(home, 'antigravity-settings.json')

/** For this start only: ask before each command, and trust the folder of the test without remembering it. */
function writeAgySettings(home: string, folders: string[]): void {
  writeFileSync(
    agySettings(home),
    JSON.stringify({ toolPermission: 'request-review', permissions: { allow: [] }, trustedWorkspaces: folders })
  )
}

export const isInstalled = (id: AgentId) => resolveOnPath(AGENTS[id].command) !== null

function cliBinary(): string {
  const os = windows ? 'win-x64' : process.platform === 'darwin' ? `mac-${process.arch}` : 'linux-x64'
  const file = process.env['OSTIO_CLI'] ?? join(root, 'bin', os, windows ? 'ostio.exe' : 'ostio')
  if (!existsSync(file)) throw new Error(`No Ostio CLI at ${file}. Run: npm run build:cli`)
  return file
}

/** The plugin for Claude Code from the CLI repository, with its hooks on the CLI under test. Nothing is installed. */
function claudePlugin(target: string, cli: string): void {
  const inRepo = join('internal', 'bridge', 'plugins', 'claude', 'ostio')
  const repo =
    process.env['OSTIO_CLI_REPO'] ??
    readdirSync(resolve(root, '..'))
      .map((name) => resolve(root, '..', name))
      .find((dir) => existsSync(join(dir, 'cmd', 'ostio', 'main.go')))
  if (!repo) throw new Error('Ostio CLI source not found. Set OSTIO_CLI_REPO to its folder.')
  cpSync(join(repo, inRepo), target, { recursive: true })
  const hooks = join(target, 'hooks', 'hooks.json')
  const path = JSON.stringify(cli).slice(1, -1)
  writeFileSync(hooks, readFileSync(hooks, 'utf8').replaceAll('{{OSTIO}}', path))
}

const isFree = (port: number) =>
  new Promise<boolean>((done) => {
    const server = createServer()
    server.on('error', () => done(false))
    server.listen(port, '127.0.0.1', () => server.close(() => done(true)))
  })

/** The hub takes this port and the next one. Below the range from which the system gives ports to everybody. */
async function freePorts(): Promise<number> {
  for (let i = 0; i < 50; i++) {
    const port = 18_000 + 2 * Math.floor(Math.random() * 4_000)
    if ((await isFree(port)) && (await isFree(port + 1))) return port
  }
  throw new Error('No two free ports for the hub of the test.')
}

export interface TestApp {
  page: Page
  agent(id: AgentId, name: string): Promise<AgentSession>
  close(): Promise<void>
}

/** The built app with the real CLI and a hub of its own. The user's hub, settings and plugins stay out of it. */
export async function startApp(): Promise<TestApp> {
  if (process.env['CI']) throw new Error('Tests with real agents do not run in CI.')
  const home = mkdtempSync(join(tmpdir(), 'ostio-agents-'))
  const hubDir = join(home, 'hub')
  const port = await freePorts()
  const cli = cliBinary()

  // The app starts `claude`, and finds a small program of that name that adds the arguments for the test.
  const bin = join(home, 'bin')
  mkdirSync(bin)
  for (const id of Object.keys(AGENTS) as AgentId[]) {
    const real = resolveOnPath(AGENTS[id].command)
    if (!real) continue
    const args = AGENTS[id].args(home)
    if (id === 'claude') {
      claudePlugin(join(home, 'claude-plugin'), cli)
      // The temp folder may lie below the home folder, whose rules are for the user's own work
      const rules = join(homedir(), '.claude').replaceAll('\\', '/')
      writeFileSync(claudeSettings(home), JSON.stringify({ claudeMdExcludes: [`${rules}/**`] }))
    } else writeAgySettings(home, [])
    const line = [real, ...args].map((a) => `"${a}"`).join(' ')
    const file = join(bin, windows ? `${AGENTS[id].command}.cmd` : AGENTS[id].command)
    writeFileSync(file, windows ? `@${line} %*\r\n` : `#!/bin/sh\nexec ${line} "$@"\n`)
    chmodSync(file, 0o755)
  }

  // A test may itself run inside an agent; its variables would make the new one a part of it.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (e): e is [string, string] => e[1] !== undefined && !/^(CLAUDE|ANTHROPIC|ANTIGRAVITY|OSTIO_)/i.test(e[0])
    )
  )
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const folders: string[] = []
  const app: ElectronApplication = await electron.launch({
    args: [join(root, 'out', 'main', 'index.js')],
    env: {
      ...env,
      [pathKey]: `${bin}${delimiter}${env[pathKey] ?? ''}`,
      OSTIO_HUB_DIR: hubDir,
      OSTIO_HUB_PORT: String(port),
      OSTIO_CLI: cli,
      OSTIO_DESKTOP_STATE: join(home, 'desktop-state.json')
    }
  })

  const close = async () => {
    const { pid } = app.process()
    // An agent may hold up the app that wants to quit
    const late = new Promise<void>((done) => setTimeout(done, 8_000))
    await Promise.race([app.close().catch(() => {}), late])
    if (pid) await killProcessTree(pid)
    endHub(port)
    await new Promise((done) => setTimeout(done, 500))
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1280, height: 860 }).catch(() => {})
    await expect(page.getByText('No sessions yet')).toBeVisible({ timeout: 20_000 })
    expect(JSON.parse(readFileSync(join(hubDir, 'control.json'), 'utf8')).port).toBe(port)
    return {
      page,
      close,
      async agent(id, name) {
        const session = new AgentSession(page, id, name)
        if (id === 'antigravity') writeAgySettings(home, folders.concat(session.folder))
        folders.push(session.folder)
        await session.start()
        return session
      }
    }
  } catch (err) {
    await close()
    throw err
  }
}

/** The hub outlives the app on purpose, so it is ended by the port that only this test has. */
function endHub(port: number): void {
  try {
    if (windows) {
      const stop = `Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`
      execFileSync('powershell', ['-NoProfile', '-Command', stop], { stdio: 'ignore' })
    } else {
      execFileSync('sh', ['-c', `kill $(lsof -ti tcp:${port} -s tcp:listen)`], { stdio: 'ignore' })
    }
  } catch {
    // it has ended already
  }
}

/** Presses Allow on the card for this message, and again where the app warns that the agent may act without asking. */
export async function allowMessage(page: Page, from: string, to: string): Promise<string> {
  const heading = page.getByRole('heading', { name: `${from} wants to message ${to}` })
  await expect(async () => {
    if (!(await heading.isVisible())) {
      const waiting = page.getByRole('region', { name: 'Needs you' }).getByRole('button')
      await waiting.filter({ hasText: from }).first().click({ timeout: 1000 })
    }
    await expect(heading).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  const text = (await page.getByLabel('Message content').innerText()).trim()
  const allow = page.getByRole('button', { name: 'Allow', exact: true })
  await expect(async () => {
    if (await heading.isVisible()) {
      await page.getByLabel('Message content').evaluate((el) => (el.scrollTop = el.scrollHeight))
      await allow.click({ timeout: 2000 })
    }
    await expect(heading).toBeHidden({ timeout: 1500 })
  }).toPass({ timeout: 20_000 })
  return text
}

/** An answer passes by itself in a conversation that is allowed, unless its receiver may act without asking. */
export async function allowIfAsked(page: Page, from: string, to: string): Promise<void> {
  const waits = page.getByRole('region', { name: 'Needs you' }).getByRole('button').filter({ hasText: from })
  if (await waits.first().waitFor({ timeout: 1000 }).then(() => true, () => false)) await allowMessage(page, from, to)
}

/** The messages in the conversation of this session, as the Messages tab shows them. */
export async function messagesOf(page: Page, name: string): Promise<{ from: string; text: string }[]> {
  await page.getByRole('button', { name: new RegExp(`^${name}, `) }).click()
  await page.getByRole('tab', { name: 'Messages' }).click()
  return page.getByRole('article').evaluateAll((rows) =>
    rows.map((row) => ({
      from: row.querySelector('.message-sender')?.textContent ?? '',
      text: row.querySelector('.message-text')?.textContent ?? ''
    }))
  )
}

/** A real agent in a terminal of the app, used as a person would: typing, reading the screen, answering. */
export class AgentSession {
  /** Every question that was answered with yes, for a test to look at. */
  readonly approved: string[] = []

  constructor(
    private readonly page: Page,
    readonly id: AgentId,
    readonly name: string
  ) {}

  get folder(): string {
    return join(WORK, `${this.id}-${this.name}`)
  }

  async start(): Promise<void> {
    rmSync(this.folder, { recursive: true, force: true })
    mkdirSync(this.folder, { recursive: true })
    if (!existsSync(join(WORK, '.git'))) execFileSync('git', ['init', '--quiet'], { cwd: WORK })
    const { page } = this
    await page.getByRole('button', { name: /new session/i }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New session' })
    await dialog.getByLabel('Agent').selectOption({ label: AGENTS[this.id].name })
    await dialog.getByLabel('Folder').fill(this.folder)
    await dialog.getByLabel('Session name').fill(this.name)
    // This button only creates: the driver never connects an agent, which would change the user's plugins.
    const create = dialog.getByRole('button', { name: /^(Create session|Create without connecting)$/ })
    const without = dialog.getByRole('button', { name: 'Create without connecting' })
    await expect(async () => {
      if (await without.isVisible()) await without.click()
      else if (await create.isVisible()) await create.click()
      await expect(dialog).toBeHidden({ timeout: 1500 })
    }).toPass({ timeout: 25_000 })
    await this.settle(60_000)
    const ended = await this.ended()
    if (ended) throw new Error(`${this.name} ended at its start: ${ended}. Its screen:\n${await this.screen()}`)
  }

  /** What the list says about a program that is not running any more; null while it runs. */
  private async ended(): Promise<string | null> {
    return this.page.evaluate(async (name) => {
      const row = [...document.querySelectorAll('.session-row')].find(
        (r) => r.querySelector('.session-row-name')?.textContent === name
      )
      const line = row?.querySelector('.session-row-line')?.textContent ?? ''
      return /^Stopped|^Idle$/.test(line) && !row?.getAttribute('aria-label')?.includes('Working') ? line : null
    }, this.name)
  }

  async open(): Promise<void> {
    if ((await this.page.locator('.titlebar-session-name').textContent()) !== this.name) {
      await this.page.getByRole('button', { name: new RegExp(`^${this.name}, `) }).click()
    }
    await this.page.getByRole('tab', { name: 'Terminal' }).click()
  }

  /** The rows of the terminal that are visible now. */
  async screen(): Promise<string> {
    await this.open()
    const rows = this.page.locator('.terminal-host .xterm-accessibility-tree > div')
    const read = async () =>
      (await rows.allTextContents()).map((r) => r.replace(/\u00a0/g, ' ').trimEnd()).join('\n')
    // The app draws the terminal anew when it comes back into view; until then it is empty
    let text = await read()
    for (let i = 0; i < 25 && !text.trim(); i++) {
      await this.page.waitForTimeout(200)
      text = await read()
    }
    return text
  }

  /** Sends a message to the agent, as the user would type it. */
  async say(text: string): Promise<void> {
    await this.open()
    await this.page.locator('.terminal-host .xterm-helper-textarea').focus()
    await this.page.keyboard.type(text, { delay: 5 })
    // An agent takes Enter that comes with the text for a line break of a paste
    await this.page.waitForTimeout(400)
    await this.page.keyboard.press('Enter')
  }

  /**
   * Sends a message to the agent and gives back what it wrote after it. The rows are those of the screen, so ask for
   * short answers.
   */
  async ask(text: string, timeout?: number): Promise<string> {
    await this.say(text)
    const rows = (await this.settle(timeout)).split('\n')
    const start = rows.findLastIndex((r) => /^\s*[❯>›]\s/.test(r) && r.includes(text.slice(0, 40)))
    const rest = start < 0 ? rows : rows.slice(start + 1)
    const end = rest.findIndex((r) => /^[─━]{20,}/.test(r.trim()))
    return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim()
  }

  /** Waits until the agent has nothing more to do. Says yes to `ostio` commands, and to nothing else. */
  async settle(timeout = 90_000): Promise<string> {
    const end = Date.now() + timeout
    let before = ''
    let quietSince = Date.now()
    while (Date.now() < end) {
      const now = await this.screen()
      const asked = question(now)
      if (asked) {
        await this.answer(asked.kind, asked.command, asked.yes, now)
        quietSince = Date.now()
        before = ''
        continue
      }
      if (now !== before) {
        before = now
        quietSince = Date.now()
      } else if (now.trim() && Date.now() - quietSince > 3000) {
        return now
      }
      await this.page.waitForTimeout(250)
    }
    throw new Error(`${this.name} was not done after ${timeout / 1000} s. Its screen:\n${before}`)
  }

  /** Keeps answering the questions of this agent until something has happened, also when it wakes up by itself later. */
  async until(what: string, happened: () => Promise<boolean>, timeout = 90_000): Promise<void> {
    const end = Date.now() + timeout
    let lookAt = Date.now() + 3000 // looking may leave the terminal, so not all the time
    while (Date.now() < end) {
      const now = await this.screen()
      const asked = question(now)
      if (asked) await this.answer(asked.kind, asked.command, asked.yes, now)
      else if (Date.now() > lookAt) {
        if (await happened()) return
        lookAt = Date.now() + 4000
      }
      await this.page.waitForTimeout(300)
    }
    throw new Error(`${what}: not after ${timeout / 1000} s. The screen of ${this.name}:\n${await this.screen()}`)
  }

  private async answer(kind: string, command: string, yes: string[], screen: string): Promise<void> {
    const ours = kind === 'trust' && screen.includes(basename(WORK))
    if (!ours && !mayRun(command)) {
      throw new Error(`${this.name} asks for something that a test does not allow. Its screen:\n${screen}`)
    }
    if (kind !== 'trust') this.approved.push(command)
    await this.page.locator('.terminal-host .xterm-helper-textarea').focus()
    for (const key of yes) {
      await this.page.keyboard.press(key)
      await this.page.waitForTimeout(150)
    }
    await expect.poll(async () => (await this.screen()) !== screen, { timeout: 10_000 }).toBe(true)
  }
}
