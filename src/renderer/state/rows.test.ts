import { describe, expect, it } from 'vitest'
import { buildRows, openRow } from './rows'
import { emptyState } from '../../shared/empty-state'
import type { Session, TerminalInfo } from '../../shared/types'

function makeSession(overrides: Partial<Session>): Session {
  return {
    id: 'claude:1',
    agent: 'Claude Code',
    name: 'api_work',
    folder: 'C:\\repo\\api',
    status: 'working',
    asks: false,
    blind: false,
    seen: new Date().toISOString(),
    ...overrides
  }
}

describe('buildRows', () => {
  it('never changes row order when session statuses change', () => {
    const s1 = makeSession({ id: 'claude:1', name: 'api_work', status: 'working' })
    const s2 = makeSession({ id: 'codex:2', name: 'db_schema', agent: 'Codex CLI', status: 'idle' })
    const s3 = makeSession({ id: 'gemini:3', name: 'ui_polish', agent: 'Gemini CLI', status: 'away' })

    const before = buildRows(emptyState({ sessions: [s1, s2, s3] }), [], [])
    expect(before.map((r) => r.id)).toEqual(['claude:1', 'codex:2', 'gemini:3'])

    const after = buildRows(
      emptyState({
        sessions: [
          { ...s1, status: 'away' },
          { ...s2, status: 'working' },
          { ...s3, status: 'working' }
        ]
      }),
      [],
      []
    )
    expect(after.map((r) => r.id)).toEqual(['claude:1', 'codex:2', 'gemini:3'])
  })

  it('says that a terminal has ended, whatever the hub still says about its session', () => {
    const terminal = (o: Partial<TerminalInfo>): TerminalInfo => ({
      id: 't1',
      name: 'api_work',
      agent: 'Claude Code',
      folder: 'C:\\repo\\api',
      state: 'exited',
      exitCode: 0,
      ...o
    })
    const state = emptyState({ sessions: [makeSession({ status: 'working' })] })
    const ended = (o: Partial<TerminalInfo>) => buildRows(state, [terminal(o)], []).map((r) => r.ended)
    expect(ended({ sessionId: 'claude:1' })).toEqual([true])
    expect(ended({ sessionId: 'claude:1', state: 'running' })).toEqual([undefined])
    expect(ended({})).toEqual([undefined, true])
  })

  it('places pinned rows first in pin order, then unpinned rows', () => {
    const s1 = makeSession({ id: 'claude:1', name: 'first' })
    const s2 = makeSession({ id: 'codex:2', name: 'second' })
    const s3 = makeSession({ id: 'gemini:3', name: 'third' })

    const rows = buildRows(emptyState({ sessions: [s1, s2, s3] }), [], ['gemini:3', 'claude:1'])
    expect(rows.map((r) => r.id)).toEqual(['gemini:3', 'claude:1', 'codex:2'])
  })

  it('marks rows with held messages as needsYou while preserving their own status shape', () => {
    const s1 = makeSession({ id: 'claude:1', name: 'api_work', status: 'idle' })
    const state = emptyState({
      sessions: [s1],
      talks: [
        {
          id: 't1',
          a: 'auth_fix',
          b: 'api_work',
          state: 'asked',
          each_time: false,
          stopped: false,
          hour: 1,
          messages: [{ id: 'm1', from: 'auth_fix', text: 'hi', at: '2026-12-29T10:00:00Z', state: 'held' }]
        }
      ]
    })

    const rows = buildRows(state, [], [])
    expect(rows[0].needsYou).toBe(true)
    expect(rows[0].state).toBe('idle')
    expect(rows[0].line).toBe('Needs you')
  })

  it('includes unlinked local terminals and friend sessions', () => {
    const term: TerminalInfo = {
      id: 'term-1',
      name: 'deploy_bot',
      agent: 'Gemini CLI',
      folder: 'C:\\repo\\deploy',
      state: 'exited',
      exitCode: 1
    }
    const state = emptyState({
      remote: [
        {
          name: 'dana',
          online: true,
          sessions: [{ name: 'landing', agent: 'Claude Code', status: 'working' }]
        }
      ]
    })

    const rows = buildRows(state, [term], [])
    const local = rows.filter((r) => r.place === 'local')
    const friends = rows.filter((r) => r.place === 'friend')

    expect(local).toHaveLength(1)
    expect(local[0].state).toBe('broken')
    expect(local[0].terminalId).toBe('term-1')

    expect(friends).toHaveLength(1)
    expect(friends[0].name).toBe('dana/landing')
    expect(friends[0].state).toBe('working')
  })
})

describe('the open session', () => {
  const terminal = (id: string, sessionId?: string): TerminalInfo => ({
    id,
    name: `name_${id}`,
    agent: 'Claude Code',
    folder: 'C:\\repo\\api',
    state: 'running',
    startedAt: 0,
    ...(sessionId ? { sessionId } : {})
  })

  it('keeps a terminal in the list until its session has arrived', () => {
    const rows = buildRows(emptyState(), [terminal('t1', 'claude:9')], [])
    expect(rows.map((r) => r.id)).toEqual(['term:t1'])
  })

  it('stays on a terminal when it is shared, and when it is no longer shared', () => {
    const shared = buildRows(
      emptyState({ sessions: [makeSession({ id: 'claude:1' }), makeSession({ id: 'claude:2' })] }),
      [terminal('t1', 'claude:1'), terminal('t2', 'claude:2')],
      []
    )
    expect(openRow(shared, 'term:t2', 't2')?.id).toBe('claude:2')
    const local = buildRows(emptyState(), [terminal('t1'), terminal('t2')], [])
    expect(openRow(local, 'claude:2', 't2')?.id).toBe('term:t2')
  })

  it('opens the first session only when the open one is gone', () => {
    const rows = buildRows(emptyState(), [terminal('t1'), terminal('t2')], [])
    expect(openRow(rows, 'term:t2', undefined)?.id).toBe('term:t2')
    expect(openRow(rows, 'term:gone', 'gone')?.id).toBe('term:t1')
    expect(openRow([], 'term:t2', 't2')).toBeNull()
  })
})
