import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { oldHubRuns } from '../old'
import { engineBinary, hubArgs } from './bundled'
import { isLocked } from './lock'

export class EngineError extends Error {
  readonly code: string
  readonly fix: string

  constructor(code: string, message: string, fix = '') {
    super(message)
    this.name = 'EngineError'
    this.code = code
    this.fix = fix
  }
}

export interface EngineEndpoint {
  port: number
  key: string
}

export const STRIPPED_ENV_VARS: readonly string[] = [
  'CLAUDE_CODE_SESSION_ID',
  'ANTIGRAVITY_CONVERSATION_ID',
  'CODEX_THREAD_ID',
  'CODEX_SESSION_ID',
  'GEMINI_CLI_SESSION_ID',
  'GEMINI_SESSION_ID',
  'OPENCODE_SESSION_ID',
  'CURSOR_SESSION_ID',
  'WINDSURF_SESSION_ID',
  'ACP_SESSION_ID',
  'TMUX_PANE',
  'ANTIGRAVITY_LS_ADDRESS',
  'ANTIGRAVITY_CSRF_TOKEN'
]

export function cleanEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...baseEnv }
  for (const name of STRIPPED_ENV_VARS) {
    delete next[name]
  }
  return next
}

export function defaultHubDir(): string {
  const override = process.env['OSTIO_HUB_DIR']
  if (override && override.trim().length > 0) {
    return resolve(override)
  }
  return join(homedir(), '.ostio', 'hub')
}

export function findEngine(dir: string): EngineEndpoint | null {
  const lockPath = join(dir, 'hub.lock')
  if (!isLocked(lockPath)) {
    return null
  }

  const controlPath = join(dir, 'control.json')
  let raw: string
  try {
    raw = readFileSync(controlPath, 'utf8')
  } catch {
    return null
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }

  if (!parsed || typeof parsed !== 'object') return null
  const record = parsed as Record<string, unknown>
  const port = record['port']
  const key = record['key']

  if (
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof key !== 'string' ||
    key.length === 0
  ) {
    return null
  }

  return { port, key }
}

export interface StartEngineOptions {
  binary?: string
  timeoutMs?: number
  pollIntervalMs?: number
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

export async function startEngine(
  dir: string,
  options: StartEngineOptions = {}
): Promise<EngineEndpoint> {
  const existing = findEngine(dir)
  if (existing) return existing
  if (oldHubRuns(dir)) {
    throw new EngineError(
      'old_hub_running',
      'The hub of the old version is still running.',
      'Stop it, then select Start again. Your conversations and connections move over by themselves.'
    )
  }

  const binary = options.binary ?? engineBinary()
  const timeoutMs = options.timeoutMs ?? 9000
  const pollIntervalMs = options.pollIntervalMs ?? 200

  const env = cleanEnv()
  env['OSTIO_HUB_DIR'] = dir

  const spawnState: { error: NodeJS.ErrnoException | null } = { error: null }
  const child = spawn(binary, hubArgs(), {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env
  })

  child.on('error', (err: NodeJS.ErrnoException) => {
    spawnState.error = err
  })
  child.unref()

  const toSpawnEngineError = (err: NodeJS.ErrnoException): EngineError => {
    if (err.code === 'ENOENT') {
      return new EngineError(
        'engine_missing',
        'Ostio CLI is not installed.',
        'Install Ostio CLI (https://github.com/Toxice/ostio-cli#install) and restart Ostio.'
      )
    }
    return new EngineError(
      'engine_start_failed',
      `Could not start the Ostio hub: ${err.message}`,
      'Check that the ostio command works in your terminal and try again.'
    )
  }

  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (spawnState.error) {
      throw toSpawnEngineError(spawnState.error)
    }

    const found = findEngine(dir)
    if (found) return found

    await sleep(pollIntervalMs)
  }

  if (spawnState.error) {
    throw toSpawnEngineError(spawnState.error)
  }

  throw new EngineError(
    'engine_start_timeout',
    'The Ostio hub did not finish starting in time.',
    'Try starting it again, or run "ostio hub" in a terminal to see details.'
  )
}
