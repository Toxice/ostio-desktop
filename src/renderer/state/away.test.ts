import { describe, expect, it } from 'vitest'
import { changes, type Moment } from './away'
import { emptyState } from '../../shared/empty-state'
import type { Message, Session, Talk, TerminalInfo } from '../../shared/types'
import { makeMessage, makeSession, makeTalk } from '../../shared/test-data'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 31, 12, minute)).toISOString()
const session = (name: string, status: string, seen = 0): Session => makeSession({
  id: `claude:${name}`,
  name,
  folder: 'C:\\repo',
  status,
  seen: at(seen)
})
const message = (id: string, from: string, minute: number, state = 'read'): Message => makeMessage({
  id,
  from,
  text: `text ${id}`,
  at: at(minute),
  state
})
const talk = (messages: Message[]): Talk => makeTalk({
  id: 't',
  a: 'api',
  b: 'web',
  state: 'open',
  messages
})
const terminal = (o: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id: 'x',
  name: 'docs',
  agent: 'Codex CLI',
  folder: 'C:\\repo',
  state: 'running',
  ...o
})
const moment = (sessions: Session[], messages: Message[] = [], terminals: TerminalInfo[] = []): Moment => ({
  state: emptyState({ sessions, talks: messages.length ? [talk(messages)] : [] }),
  terminals
})
const lines = (before: Moment, after: Moment, worked: string[] = []) =>
  changes(before, after, new Set(worked)).map((i) => `${i.who}: ${i.what}`)

describe('changes', () => {
  it('lists who finished, what was sent, what waits and what ended, oldest first', () => {
    const before = moment([session('api', 'working'), session('web', 'idle')], [message('1', 'api', 1)], [terminal()])
    const after = moment(
      [session('api', 'idle', 52), session('web', 'idle')],
      [message('1', 'api', 1), message('2', 'api', 49), message('3', 'web', 55, 'held')],
      [terminal({ state: 'exited', exitCode: 1, endedAt: Date.parse(at(54)) })]
    )
    const items = changes(before, after, new Set())
    expect(items.map((i) => [i.at, i.who, i.what])).toEqual([
      [at(49), 'api to web', 'text 2'],
      [at(52), 'api', 'Finished.'],
      [at(54), 'docs', 'Stopped with exit code 1'],
      [at(55), 'web', 'Needs you: message to allow']
    ])
    expect(items.map((i) => i.open)).toEqual([
      { kind: 'message', talkId: 't', messageId: '2' },
      { kind: 'session', id: 'claude:api' },
      { kind: 'session', id: 'term:x', terminalId: 'x' },
      { kind: 'waiting', id: 'message:t' }
    ])
  })

  it('knows of a turn that began and ended in between', () => {
    const idle = [session('api', 'idle')]
    expect(lines(moment(idle), moment(idle))).toEqual([])
    expect(lines(moment(idle), moment([session('api', 'idle', 9)]), ['claude:api'])).toEqual(['api: Finished.'])
  })

  it('does not repeat what was there before, or call a working agent finished', () => {
    const held = [message('1', 'api', 1, 'held')]
    const ended = [terminal({ state: 'exited', exitCode: 1 })]
    const before = moment([session('api', 'working')], held, ended)
    expect(lines(before, before, ['claude:api'])).toEqual([])
  })

  it('says of a terminal that ended well only that it ended', () => {
    expect(
      lines(moment([], [], [terminal()]), moment([], [], [terminal({ state: 'exited', exitCode: 0, endedAt: 1 })]))
    ).toEqual(['docs: Ended'])
  })
})
