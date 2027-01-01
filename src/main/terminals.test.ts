import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import {
  createTerminalManager,
  detectAvailableAgents,
  linkSessions
} from './terminals'
import { STRIPPED_ENV_VARS } from './engine/find'
import type { TerminalInfo } from '../shared/types'
import { makeSession } from '../shared/test-data'

const tempDirs: string[] = []
const managers: Array<ReturnType<typeof createTerminalManager>> = []

function makeTempDir(prefix = 'ostio-term-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (managers.length > 0) {
    const mgr = managers.pop()
    if (mgr) await mgr.stopAll()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('detectAvailableAgents', () => {
  it('offers only agents found on PATH plus Plain terminal', () => {
    const binDir = makeTempDir('ostio-bin-')
    const ext = process.platform === 'win32' ? '.cmd' : ''
    const claudeBin = join(binDir, `claude${ext}`)
    const agyBin = join(binDir, `agy${ext}`)
    writeFileSync(claudeBin, '@echo off\n')
    writeFileSync(agyBin, '@echo off\n')
    if (process.platform !== 'win32') {
      chmodSync(claudeBin, 0o755)
      chmodSync(agyBin, 0o755)
    }

    const found = detectAvailableAgents(binDir + delimiter)
    const ids = found.map((a) => a.id)
    expect(ids).toContain('claude')
    expect(ids).toContain('antigravity')
    expect(ids).toContain('terminal')
    expect(ids).not.toContain('codex')
    expect(ids).not.toContain('gemini')
    expect(ids).not.toContain('cursor')
  })
})

describe('linkSessions', () => {
  const startedAt = Date.parse('2026-12-29T10:00:00Z')
  const session = makeSession({ seen: '2026-12-29T10:00:05Z' })

  function makeTerm(overrides: Partial<TerminalInfo>): TerminalInfo {
    return {
      id: 't1',
      name: 'api_work',
      agent: 'Claude Code',
      folder: 'C:\\repo\\api',
      state: 'running',
      startedAt,
      ...overrides
    }
  }

  it('links when name and folder match, exactly one terminal fits, and session appeared after start', () => {
    const linked = linkSessions([makeTerm({})], [session])
    expect(linked[0].sessionId).toBe('claude:1')
  })

  it('does not link either terminal when two terminals share the same name and folder', () => {
    const t1 = makeTerm({ id: 't1' })
    const t2 = makeTerm({ id: 't2' })
    const linked = linkSessions([t1, t2], [session])
    expect(linked[0].sessionId).toBeUndefined()
    expect(linked[1].sessionId).toBeUndefined()
  })

  it('links by the id of the terminal, under whatever name and folder the agent shared itself', () => {
    const two = [makeTerm({ id: 't1', name: 'One' }), makeTerm({ id: 't2', name: 'One' })]
    const shared = makeSession({ id: 'claude:x', name: 'my_agent', folder: 'D:\\else', terminal: 't2', seen: session.seen })
    expect(linkSessions(two, [shared]).map((t) => t.sessionId)).toEqual([undefined, 'claude:x'])
  })

  it('goes with the newest session of a terminal, when an agent started again in it', () => {
    const old = makeSession({ id: 'claude:old', name: 'old', terminal: 't1' })
    const linked = linkSessions([makeTerm({ name: 'other' })], [old])
    const next = makeSession({ id: 'claude:new', name: 'new', terminal: 't1' })
    expect(linkSessions(linked, [old, next])[0].sessionId).toBe('claude:new')
  })

  it('does not take a session that names another terminal because of its name', () => {
    const other = makeSession({ terminal: 'somewhere', seen: session.seen })
    expect(linkSessions([makeTerm({})], [other])[0].sessionId).toBeUndefined()
  })

  it('links a name that the hub had to write in its own way, also with an older hub', () => {
    expect(linkSessions([makeTerm({ name: 'API Work' })], [session])[0].sessionId).toBe('claude:1')
  })

  it('does not link when the session appeared before the terminal started', () => {
    const oldSession = makeSession({ seen: '2026-12-29T09:59:59Z' })
    const linked = linkSessions([makeTerm({})], [oldSession])
    expect(linked[0].sessionId).toBeUndefined()
  })
})

// Prints the pid of its child, and both run until they are killed.
const parentScript = `
  const { spawn } = require('node:child_process');
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
    // as a dev server that an agent starts: it does not end with the console
    detached: process.platform === 'win32'
  });
  console.log('CHILD_PID=' + child.pid);
  setInterval(() => {}, 1000);
`

describe('terminal process lifecycle', () => {
  it('strips agent env vars from child environment and reports non-zero exit as broken', async () => {
    const dir = makeTempDir()
    const origVals: Record<string, string | undefined> = {}
    for (const v of STRIPPED_ENV_VARS) {
      origVals[v] = process.env[v]
      process.env[v] = 'leaked-parent-val'
    }

    let output = ''
    const exitPromise = new Promise<TerminalInfo>((resolveExit) => {
      const mgr = createTerminalManager({
        onData: (_id, data) => {
          output += data
        },
        onChange: (list) => {
          const t = list[0]
          if (t && t.state === 'exited') resolveExit(t)
        }
      })
      managers.push(mgr)

      const script = `const vars = ${JSON.stringify(STRIPPED_ENV_VARS)}; const leaked = vars.filter(k => process.env[k]); console.log('LEAKED=' + leaked.length + ' ID=' + process.env.OSTIO_TERMINAL); process.exit(2);`
      void mgr.startTerminal({
        name: 'env_check',
        agentId: 'terminal',
        folder: dir,
        commandOverride: process.execPath,
        argsOverride: ['-e', script]
      })
    })

    try {
      const exited = await exitPromise
      expect(output).toContain(`LEAKED=0 ID=${exited.id}`)
      expect(exited.state).toBe('exited')
      expect(exited.exitCode).toBe(2)
    } finally {
      for (const v of STRIPPED_ENV_VARS) {
        if (origVals[v] === undefined) delete process.env[v]
        else process.env[v] = origVals[v]
      }
    }
  }, 15_000)

  it('kills the entire process tree when stopTerminal is called on Windows', async () => {
    const dir = makeTempDir()
    let output = ''
    let gotGrandchild!: (pid: number) => void
    const grandchildPidPromise = new Promise<number>((r) => {
      gotGrandchild = r
    })

    const mgr = createTerminalManager({
      onData: (_id, data) => {
        output += data
        const match = output.match(/CHILD_PID=(\d+)/)
        if (match) gotGrandchild(Number(match[1]))
      }
    })
    managers.push(mgr)


    const term = await mgr.startTerminal({
      name: 'tree_test',
      agentId: 'terminal',
      folder: dir,
      commandOverride: process.execPath,
      argsOverride: ['-e', parentScript]
    })

    const childPid = await grandchildPidPromise
    expect(childPid).toBeGreaterThan(0)

    await mgr.stopTerminal(term.id)
    // Give OS a brief moment to reap killed processes
    await new Promise((r) => setTimeout(r, 250))

    let alive = true
    try {
      process.kill(childPid, 0)
    } catch {
      alive = false
    }
    expect(alive).toBe(false)
  }, 15_000)

  it('closes a running terminal with its children and takes it off the list', async () => {
    let output = ''
    const lists: TerminalInfo[][] = []
    const mgr = createTerminalManager({
      onData: (_id, data) => {
        output += data
      },
      onChange: (list) => lists.push(list)
    })
    managers.push(mgr)
    const term = await mgr.startTerminal({
      name: 'close_test',
      agentId: 'terminal',
      folder: makeTempDir(),
      commandOverride: process.execPath,
      argsOverride: ['-e', parentScript]
    })
    await vi.waitFor(() => expect(output).toMatch(/CHILD_PID=\d+/), { timeout: 10_000 })
    const childPid = Number(output.match(/CHILD_PID=(\d+)/)![1])

    await mgr.closeTerminal(term.id)
    expect(mgr.listTerminals()).toEqual([])
    await vi.waitFor(() => expect(() => process.kill(childPid, 0)).toThrow(), { timeout: 5_000 })
    await new Promise((r) => setTimeout(r, 300)) // the exit event comes late
    expect(lists.at(-1)).toEqual([])
    expect(mgr.hasRunning()).toBe(false)
  }, 20_000)

  it('takes an ended terminal off the list and ignores an unknown one', async () => {
    const mgr = createTerminalManager()
    managers.push(mgr)
    const term = await mgr.startTerminal({
      name: 'ended',
      agentId: 'terminal',
      folder: makeTempDir(),
      commandOverride: process.execPath,
      argsOverride: ['-e', 'process.exit(0)']
    })
    await vi.waitFor(() => expect(mgr.listTerminals()[0].state).toBe('exited'), { timeout: 10_000 })
    await mgr.closeTerminal('nobody')
    expect(mgr.listTerminals()).toHaveLength(1)
    await mgr.closeTerminal(term.id)
    expect(mgr.listTerminals()).toEqual([])
  }, 15_000)
})
