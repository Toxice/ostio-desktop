import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rememberSessions, withFolders } from './sessions'
import type { TerminalInfo } from '../shared/types'

const terminal = (name: string, o: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id: name,
  name,
  agent: 'Claude Code',
  folder: `C:\\code\\${name}`,
  state: 'running',
  ...o
})
const saved = (name: string, agentId = 'claude') => ({ name, agentId, folder: `C:\\code\\${name}` })

describe('rememberSessions', () => {
  it('leaves the list of the last time alone until a session starts', () => {
    const save = vi.fn()
    const remember = rememberSessions(save)
    remember([])
    remember([])
    expect(save).not.toHaveBeenCalled()
  })

  it('writes each change once: closing takes a session out, ending with the app does not', () => {
    const save = vi.fn()
    const remember = rememberSessions(save)
    const [a, b] = [terminal('a'), terminal('b', { agent: 'Plain terminal' })]
    remember([a])
    remember([a, b])
    remember([a, { ...b, sessionId: 'x' }])
    remember([{ ...a, state: 'exited' }, { ...b, state: 'exited' }]) // as when the app quits
    expect(save.mock.calls).toEqual([[[saved('a')]], [[saved('a'), saved('b', 'terminal')]]])
    remember([b])
    remember([])
    expect(save.mock.calls.slice(2)).toEqual([[[saved('b', 'terminal')]], [[]]])
  })

  it('keeps at most 20', () => {
    const save = vi.fn()
    rememberSessions(save)(Array.from({ length: 25 }, (_, i) => terminal(`s${i}`)))
    expect(save.mock.calls[0][0]).toHaveLength(20)
  })
})

describe('withFolders', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ostio-sessions-'))
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('says which folders are still there; a file is no folder', async () => {
    writeFileSync(join(dir, 'file'), '')
    const at = (folder: string) => ({ name: 'a', agentId: 'claude', folder })
    const list = await withFolders([at(dir), at(join(dir, 'gone')), at(join(dir, 'file'))])
    expect(list.map((s) => s.exists)).toEqual([true, false, false])
  })
})
