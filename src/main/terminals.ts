import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { delimiter, join, normalize, resolve } from 'node:path'
import { promisify } from 'node:util'
import * as pty from 'node-pty'
import { AGENTS, computeWorktreePath, findAgentDefinition, type AgentDefinition } from '../shared/agents'
import { hubName } from '../shared/hub-name'
import { withBundledCli } from './engine/bundled'
import { cleanEnv } from './engine/find'
import { killProcessTree } from './kill'
import type { Session, StartTerminalRequest, TerminalInfo } from '../shared/types'

const execFileAsync = promisify(execFile)
const MAX_BUFFER_CHARS = 512 * 1024

function isExecutableFile(filePath: string, platform: NodeJS.Platform): boolean {
  try {
    const st = statSync(filePath)
    if (!st.isFile()) return false
    if (platform === 'win32') return true
    accessSync(filePath, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function resolveOnPath(
  command: string,
  envPath: string = process.env['PATH'] ?? '',
  platform: NodeJS.Platform = process.platform
): string | null {
  if (!command) return null
  const dirs = envPath.split(delimiter).filter((d) => d.length > 0)
  const exts =
    platform === 'win32'
      ? (process.env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD')
          .split(';')
          .filter((e) => e.length > 0)
      : ['']

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate =
        platform === 'win32' && command.toLowerCase().endsWith(ext.toLowerCase())
          ? join(dir, command)
          : join(dir, `${command}${ext}`)
      if (isExecutableFile(candidate, platform)) {
        return candidate
      }
    }
  }
  return null
}

export function detectAvailableAgents(
  envPath: string = process.env['PATH'] ?? '',
  platform: NodeJS.Platform = process.platform
): AgentDefinition[] {
  return AGENTS.filter((agent) => {
    if (!agent.command) return true
    return resolveOnPath(agent.command, envPath, platform) !== null
  })
}

function normalizeFolder(folder: string, platform: NodeJS.Platform = process.platform): string {
  const cleaned = normalize(resolve(folder)).replace(/[\\/]+$/, '')
  return platform === 'win32' ? cleaned.toLowerCase() : cleaned
}

export function linkSessions(
  terminals: TerminalInfo[],
  sessions: Session[],
  platform: NodeJS.Platform = process.platform
): TerminalInfo[] {
  const sessionIds = new Set(sessions.map((s) => s.id))
  // The newest counts: an agent that starts again in a terminal is a new session there
  const byTerminal = new Map(sessions.filter((s) => s.terminal).map((s) => [s.terminal, s.id]))
  const alreadyLinkedSessionIds = new Set<string>()
  const next: TerminalInfo[] = terminals.map((t): TerminalInfo => {
    const own = byTerminal.get(t.id)
    if (own) {
      alreadyLinkedSessionIds.add(own)
      return t.sessionId === own ? t : { ...t, sessionId: own }
    }
    if (t.sessionId && sessionIds.has(t.sessionId)) {
      alreadyLinkedSessionIds.add(t.sessionId)
      return t
    }
    if (t.sessionId && !sessionIds.has(t.sessionId)) {
      const { sessionId: _dropped, ...rest } = t
      return rest
    }
    return t
  })

  // A hub before 0.7.0 does not name the terminal: then the name and the folder have to do
  // Group unlinked terminals by (name, normalizedFolder)
  const keyOf = (name: string, folder: string) => `${hubName(name)}\0${normalizeFolder(folder, platform)}`
  const unlinkedByKey = new Map<string, number[]>()
  next.forEach((term, idx) => {
    if (term.sessionId) return
    const key = keyOf(term.name, term.folder)
    const list = unlinkedByKey.get(key)
    if (list) list.push(idx)
    else unlinkedByKey.set(key, [idx])
  })

  for (const session of sessions) {
    if (alreadyLinkedSessionIds.has(session.id)) continue
    if (!session.folder || session.terminal) continue
    const key = keyOf(session.name, session.folder)
    const matches = unlinkedByKey.get(key)
    // Link ONLY if exactly one unlinked terminal matches name + folder
    if (!matches || matches.length !== 1) continue

    const idx = matches[0]
    const term = next[idx]
    const seenAt = Date.parse(session.seen)
    const startedAt = term.startedAt ?? 0
    if (Number.isNaN(seenAt) || seenAt < startedAt) continue

    next[idx] = { ...term, sessionId: session.id }
    alreadyLinkedSessionIds.add(session.id)
    unlinkedByKey.delete(key)
  }

  return next
}

export interface StartTerminalInternalOptions extends StartTerminalRequest {
  cols?: number
  rows?: number
  commandOverride?: string
  argsOverride?: string[]
}

export interface TerminalManagerOptions {
  onData?: (id: string, data: string) => void
  onChange?: (terminals: TerminalInfo[]) => void
}

interface ManagedTerminal {
  info: TerminalInfo
  pty: pty.IPty
  buffer: string
}

function defaultShellCommand(): { file: string; args: string[] } {
  if (process.platform === 'win32') {
    const pwsh = resolveOnPath('powershell.exe')
    return { file: pwsh ?? process.env['COMSPEC'] ?? 'cmd.exe', args: [] }
  }
  return { file: process.env['SHELL'] || '/bin/sh', args: [] }
}

function toPtySpawn(resolvedBin: string, args: string[]): { file: string; args: string[] } {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolvedBin)) {
    return {
      file: process.env['COMSPEC'] ?? 'cmd.exe',
      args: ['/c', resolvedBin, ...args]
    }
  }
  return { file: resolvedBin, args }
}

export function createTerminalManager(options: TerminalManagerOptions = {}) {
  const entries = new Map<string, ManagedTerminal>()
  let lastSessions: Session[] = []

  const snapshot = (): TerminalInfo[] => {
    const raw = Array.from(entries.values()).map((e) => e.info)
    const linked = linkSessions(raw, lastSessions)
    // Persist newly resolved links back into entries so they stay stable
    linked.forEach((item) => {
      const entry = entries.get(item.id)
      if (entry && entry.info.sessionId !== item.sessionId) {
        entry.info = item
      }
    })
    return linked
  }

  const notifyChange = () => {
    options.onChange?.(snapshot())
  }

  return {
    async startTerminal(req: StartTerminalInternalOptions): Promise<TerminalInfo> {
      const name = req.name.trim()
      if (!name) throw new Error('Enter a session name.')

      let targetFolder = resolve(req.folder.trim())
      if (!existsSync(targetFolder)) {
        throw new Error(`Folder does not exist: ${targetFolder}`)
      }

      if (req.worktree?.branch) {
        const branch = req.worktree.branch.trim()
        if (!branch) throw new Error('Enter a branch name for the worktree.')
        const wtPath = computeWorktreePath(targetFolder, branch)
        if (!wtPath) throw new Error('Invalid branch name for the worktree.')
        await execFileAsync('git', ['worktree', 'add', wtPath, '-b', branch], {
          cwd: targetFolder,
          timeout: 15_000,
          windowsHide: true,
          env: cleanEnv()
        })
        targetFolder = resolve(wtPath)
      }

      const def = findAgentDefinition(req.agentId)
      let spawnSpec: { file: string; args: string[] }
      let agentDisplay = def?.name ?? 'Plain terminal'

      if (req.commandOverride) {
        spawnSpec = { file: req.commandOverride, args: req.argsOverride ?? [] }
      } else if (!def || !def.command) {
        spawnSpec = defaultShellCommand()
        agentDisplay = 'Plain terminal'
      } else {
        const resolved = resolveOnPath(def.command)
        if (!resolved) {
          throw new Error(`${def.name} (${def.command}) was not found on PATH.`)
        }
        spawnSpec = toPtySpawn(resolved, [])
      }

      const envRecord: Record<string, string> = {}
      for (const [k, v] of Object.entries(withBundledCli(cleanEnv()))) {
        if (typeof v === 'string') envRecord[k] = v
      }
      envRecord['TERM'] = envRecord['TERM'] || 'xterm-256color'
      envRecord['COLORTERM'] = 'truecolor'

      const id = randomUUID()
      envRecord['OSTIO_TERMINAL'] = id // `ostio share` tells it to the hub
      const startedAt = Date.now()

      const child = pty.spawn(spawnSpec.file, spawnSpec.args, {
        name: 'xterm-256color',
        cols: req.cols ?? 100,
        rows: req.rows ?? 30,
        cwd: targetFolder,
        env: envRecord
      })

      const info: TerminalInfo = {
        id,
        name,
        agent: agentDisplay,
        folder: targetFolder,
        state: 'running',
        startedAt
      }

      const managed: ManagedTerminal = { info, pty: child, buffer: '' }
      entries.set(id, managed)

      child.onData((data) => {
        managed.buffer += data
        if (managed.buffer.length > MAX_BUFFER_CHARS) {
          managed.buffer = managed.buffer.slice(managed.buffer.length - MAX_BUFFER_CHARS)
        }
        options.onData?.(id, data)
      })

      child.onExit(({ exitCode }) => {
        if (entries.get(id) !== managed) return // closed meanwhile
        managed.info = {
          ...managed.info,
          state: 'exited',
          exitCode,
          endedAt: Date.now()
        }
        notifyChange()
      })

      notifyChange()
      return managed.info
    },

    writeTerminal(id: string, data: string): void {
      const entry = entries.get(id)
      if (!entry || entry.info.state !== 'running') {
        throw new Error('Terminal is not running.')
      }
      entry.pty.write(data)
    },

    resizeTerminal(id: string, cols: number, rows: number): void {
      const entry = entries.get(id)
      if (!entry || entry.info.state !== 'running') return
      const safeCols = Math.max(2, Math.min(1000, Math.floor(cols)))
      const safeRows = Math.max(1, Math.min(500, Math.floor(rows)))
      entry.pty.resize(safeCols, safeRows)
    },

    async stopTerminal(id: string): Promise<void> {
      const entry = entries.get(id)
      if (!entry) return
      await killProcessTree(entry.pty.pid) // first: without its parent a child is not found any more
      try {
        entry.pty.kill()
      } catch {
        // It has ended
      }
      if (entry.info.state === 'running') {
        entry.info = { ...entry.info, state: 'exited', endedAt: Date.now() }
        notifyChange()
      }
    },

    /** Stops it when it runs, and takes it off the list. */
    async closeTerminal(id: string): Promise<void> {
      const entry = entries.get(id)
      if (!entry) return
      if (entry.info.state === 'running') await this.stopTerminal(id)
      entries.delete(id)
      notifyChange()
    },

    async stopAll(): Promise<void> {
      const ids = Array.from(entries.keys())
      await Promise.all(ids.map((id) => this.stopTerminal(id)))
    },

    getBuffer(id: string): string {
      return entries.get(id)?.buffer ?? ''
    },

    updateSessions(sessions: Session[]): void {
      lastSessions = sessions
      notifyChange()
    },

    listTerminals(): TerminalInfo[] {
      return snapshot()
    },

    hasRunning(): boolean {
      for (const entry of entries.values()) {
        if (entry.info.state === 'running') return true
      }
      return false
    }
  }
}
