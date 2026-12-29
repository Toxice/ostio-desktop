import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAgentSetup, runCli, type RunResult } from './setup'
import type { AgentLink } from '../../shared/types'

const link = (over: Partial<AgentLink> = {}): AgentLink => ({
  id: 'claude',
  name: 'Claude Code',
  state: 'off',
  folder: 'C:\\x',
  commands: ['claude plugin install ostio@ostio'],
  note: '',
  after: 'Restart the Claude Code sessions that are open.',
  problem: '',
  ...over
})
const ok = (stdout = ''): RunResult => ({ code: 0, stdout, stderr: '' })

/** statuses: what each --status says in turn; the last one stays. */
function setup(statuses: unknown[], change: RunResult = ok()) {
  const runs: Array<{ args: string[]; timeoutMs: number }> = []
  let now = 0
  let most = 0
  const agents = createAgentSetup(async (args, timeoutMs) => {
    runs.push({ args, timeoutMs })
    most = Math.max(most, ++now)
    await new Promise((r) => setTimeout(r, 5))
    now--
    if (!args.includes('--status')) return change
    const next = statuses.length > 1 ? statuses.shift() : statuses[0]
    if (typeof next === 'object' && next && 'code' in next) return next as RunResult
    return ok(typeof next === 'string' ? next : JSON.stringify(next))
  })
  const changes = () => runs.map((r) => r.args.join(' ')).filter((a) => !a.includes('--status'))
  return { agents, runs, changes, most: () => most }
}

describe('agent setup', () => {
  it('lists the agents that are on this computer', async () => {
    const { agents, runs } = setup([
      [link(), link({ id: 'codex', state: 'missing' }), { id: 'bad' }, link({ id: 'x', state: 'new' as never })]
    ])
    expect(await agents.links()).toEqual([link()])
    expect(runs).toEqual([{ args: ['setup', '--status'], timeoutMs: 15_000 }])
  })

  it('says null when it cannot check, as with a CLI that does not know --status', async () => {
    for (const answer of [{ code: 2, stdout: '', stderr: 'flag' }, 'nonsense', '{}', { code: -1, stdout: '', stderr: '' }]) {
      expect(await setup([answer]).agents.links()).toBeNull()
    }
  })

  it('connects and says so only when the agent agrees', async () => {
    const good = setup([[link()], [link({ state: 'on' })]])
    await good.agents.links()
    expect(await good.agents.connect('claude')).toEqual({ ok: true, agent: link({ state: 'on' }) })
    expect(good.runs[1]).toEqual({ args: ['setup', '--agent', 'claude', '--yes'], timeoutMs: 60_000 })

    const still = setup([[link()]], ok('did something'))
    await still.agents.links()
    expect(await still.agents.connect('claude')).toEqual({
      ok: false,
      message: 'Claude Code is still not connected.',
      fix: 'Close its open sessions and try again.',
      output: 'did something'
    })
  })

  it('gives the reason of a failure, without control characters', async () => {
    const long = 'x'.repeat(5000)
    const { agents } = setup([[link()]], { code: 1, stdout: `${long}\n\u001b[31mred\u001b[0m\u202e`, stderr: 'no\r\n' })
    await agents.links()
    const res = await agents.connect('claude')
    expect(res).toMatchObject({ ok: false, message: 'Claude Code could not be connected.' })
    const output = res.ok ? '' : res.output
    expect(output).toHaveLength(4000)
    expect(output.endsWith('x\nred\nno')).toBe(true)
  })

  it('does not say "not connected" when it could not check afterwards', async () => {
    const { agents } = setup([[link()], 'nonsense'])
    await agents.links()
    expect(await agents.connect('claude')).toEqual({ ok: true, agent: link({ state: 'unknown' }) })
  })

  it('gives the problem that the CLI names as the way to fix it', async () => {
    const { agents } = setup([[link({ problem: 'Turn it on in Claude Code.' })]], { code: 1, stdout: '', stderr: '' })
    await agents.links()
    expect(await agents.connect('claude')).toMatchObject({ ok: false, fix: 'Turn it on in Claude Code.' })
  })

  it('disconnects', async () => {
    const { agents, changes } = setup([[link({ state: 'on' })], [link()]])
    await agents.links()
    expect(await agents.disconnect('claude')).toEqual({ ok: true, agent: link() })
    expect(changes()).toEqual(['setup --agent claude --remove --yes'])
    const stuck = setup([[link({ state: 'on' })]], { code: 1, stdout: '', stderr: '' })
    await stuck.agents.links()
    expect(await stuck.agents.disconnect('claude')).toMatchObject({
      ok: false,
      message: 'Claude Code could not be disconnected.'
    })
  })

  it('runs nothing for an id that was not listed', async () => {
    const { agents, changes } = setup([[link()]])
    await agents.links()
    for (const id of ['../x', '--remove', 'codex', 7 as never]) {
      expect(await agents.connect(id)).toMatchObject({ ok: false })
      expect(await agents.disconnect(id)).toMatchObject({ ok: false })
    }
    expect(changes()).toEqual([])
  })

  it('never runs two at once', async () => {
    const { agents, most } = setup([[link({ state: 'old' })]])
    await agents.links()
    await Promise.all([agents.connect('claude'), agents.updateOld(), agents.connect('claude'), agents.links()])
    expect(most()).toBe(1)
  })

  it('updates old plugins only, and never throws', async () => {
    const { agents, changes } = setup([
      [link({ id: 'claude', state: 'old' }), link({ id: 'antigravity', state: 'off' }), link({ id: 'gemini', state: 'manual' })]
    ])
    await agents.updateOld()
    expect(changes()).toEqual(['setup --agent claude --yes'])
    const broken = createAgentSetup(async () => {
      throw new Error('boom')
    })
    await expect(broken.updateOld()).resolves.toBeUndefined()
    expect(await broken.links()).toBeNull()
  })
})

describe('running the CLI', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('gives the exit code and both outputs, and -1 when there is no such program', async () => {
    vi.stubEnv('OSTIO_CLI', process.execPath)
    const script = "console.log('out'); console.error('err'); process.exit(3)"
    expect(await runCli(['-e', script], 10_000)).toEqual({ code: 3, stdout: 'out\n', stderr: 'err\n' })
    vi.stubEnv('OSTIO_CLI', 'definitely-nonexistent-ostio-bin-xyz')
    expect((await runCli(['version'], 10_000)).code).toBe(-1)
  })

  it('stops the agent command too when the time is over', async () => {
    vi.stubEnv('OSTIO_CLI', process.execPath)
    const script = `
      const { spawn } = require('node:child_process')
      const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' })
      console.log('PID=' + child.pid)
      setInterval(() => {}, 1000)`
    const res = await runCli(['-e', script], 1500)
    expect(res.code).toBe(-1)
    const pid = Number(res.stdout.match(/PID=(\d+)/)![1])
    expect(() => process.kill(pid, 0)).toThrow()
  }, 15_000)
})
