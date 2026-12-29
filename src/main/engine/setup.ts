import { spawn } from 'node:child_process'
import { killProcessTree } from '../kill'
import { engineBinary, withBundledCli } from './bundled'
import { cleanEnv } from './find'
import type { AgentLink, SetupResult } from '../../shared/types'

export interface RunResult {
  code: number // -1: it did not run, or did not end in time
  stdout: string
  stderr: string
}
export type Runner = (args: string[], timeoutMs: number) => Promise<RunResult>

const STATES: ReadonlySet<string> = new Set(['missing', 'on', 'old', 'off', 'manual', 'unknown'])
const OUTPUT_MOST = 4000

/** It ends only when the agent's command that it started has ended too: the next one would work on the same files. */
export const runCli: Runner = (args, timeoutMs) =>
  new Promise((resolve) => {
    const out: RunResult = { code: -1, stdout: '', stderr: '' }
    const child = spawn(engineBinary(), args, {
      env: withBundledCli(cleanEnv()),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32' // a group of its own, which can be ended as one
    })
    child.stdout.setEncoding('utf8').on('data', (s: string) => (out.stdout += s))
    child.stderr.setEncoding('utf8').on('data', (s: string) => (out.stderr += s))
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      void killProcessTree(child.pid ?? 0)
      setTimeout(() => resolve(out), 5000).unref() // something holds on: do not wait for ever
    }, timeoutMs)
    child.on('error', () => {
      clearTimeout(timer)
      resolve(out)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ ...out, code: timedOut ? -1 : (code ?? -1) })
    })
  })

function isLink(value: unknown): value is AgentLink {
  const a = value as AgentLink
  return (
    typeof a === 'object' &&
    a !== null &&
    [a.id, a.name, a.folder, a.note, a.after, a.problem].every((v) => typeof v === 'string') &&
    STATES.has(a.state) &&
    Array.isArray(a.commands) &&
    a.commands.every((c) => typeof c === 'string')
  )
}

function plain(text: string): string {
  return text
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/[^\P{C}\n\t]/gu, '')
    .trim()
    .slice(-OUTPUT_MOST)
}

/** Connects agents by running `ostio setup`, the only place that knows how each of them is set up. */
export function createAgentSetup(run: Runner = runCli) {
  let known: AgentLink[] = []
  let last: Promise<unknown> = Promise.resolve()

  // Two at once would write the same files.
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job)
    last = mine.catch(() => {})
    return mine
  }

  /** null: it could not check, as with a CLI from before --status. What was known stays known. */
  const ask = async (): Promise<AgentLink[] | null> => {
    try {
      const { code, stdout } = await run(['setup', '--status'], 15_000)
      const list: unknown = code === 0 ? JSON.parse(stdout) : null
      if (!Array.isArray(list)) return null
      known = list.filter(isLink).filter((a) => a.state !== 'missing')
      return known
    } catch {
      return null
    }
  }

  const change = (id: string, connect: boolean): Promise<SetupResult> =>
    inTurn(async () => {
      const agent = known.find((a) => a.id === id)
      if (!agent) {
        return { ok: false, message: 'Unknown agent.', fix: 'Refresh and try again.', output: '' }
      }
      const word = connect ? 'connected' : 'disconnected'
      const failed = (message: string, output: string): SetupResult => ({
        ok: false,
        message,
        fix: known.find((a) => a.id === id)?.problem || 'Close its open sessions and try again.',
        output
      })
      try {
        const args = ['setup', '--agent', agent.id, ...(connect ? [] : ['--remove']), '--yes']
        const res = await run(args, 60_000)
        const output = plain(`${res.stdout}\n${res.stderr}`)
        const list = await ask()
        const now = list
          ? list.find((a) => a.id === agent.id)
          : { ...agent, state: 'unknown' as const }
        if (res.code !== 0) return failed(`${agent.name} could not be ${word}.`, output)
        if (now && (now.state === (connect ? 'on' : 'off') || now.state === 'unknown')) {
          return { ok: true, agent: now }
        }
        return failed(`${agent.name} is still ${connect ? 'not connected' : 'connected'}.`, output)
      } catch (err) {
        return failed(`${agent.name} could not be ${word}.`, plain(String(err)))
      }
    })

  const links = (): Promise<AgentLink[] | null> => inTurn(ask)
  const connect = (id: string) => change(id, true)

  return {
    links,
    connect,
    disconnect: (id: string) => change(id, false),
    /** The user allowed these plugins before; a new version of the app brings new ones. */
    async updateOld(): Promise<void> {
      for (const agent of (await links()) ?? []) {
        if (agent.state === 'old') await connect(agent.id)
      }
    }
  }
}
