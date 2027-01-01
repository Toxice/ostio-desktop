import { describe, expect, it } from 'vitest'
import { allowedNow, deliveries, type Sides } from './delivery'
import { emptyState } from '../../shared/empty-state'
import type { Message, Talk } from '../../shared/types'
import type { Row } from './rows'
import { makeMessage, makeTalk } from '../../shared/test-data'

const now = Date.UTC(2026, 11, 31, 14, 10)
const m = (from: string, state: string, minutesAgo = 5, id = `${from}-${minutesAgo}`): Message => makeMessage({
  id,
  from,
  text: 'x',
  at: new Date(now - minutesAgo * 60_000).toISOString(),
  state
})
const talk = (messages: Message[], o: Partial<Talk> = {}): Talk => makeTalk({
  id: 't',
  a: 'orders_api',
  b: 'orders_web',
  state: 'open',
  messages,
  ...o
})
const row = (name: string, state: Row['state'], o: Partial<Row> = {}): Row => ({
  id: `claude:${name}`,
  name,
  agent: 'Claude Code',
  folder: 'C:\\repo',
  line: '',
  state,
  needsYou: false,
  unread: 0,
  place: 'local',
  ...o
})
/** The line under the only message, from orders_api to orders_web. */
const line = (message: Message, web: Row | null, o: Partial<Talk> = {}, api = row('orders_api', 'idle'), allowedAt = {}) => {
  const sides: Sides = { orders_api: api, orders_web: web }
  return deliveries(talk([message], o), sides, allowedAt, now).get(message.id) ?? null
}
const sent = (state: string, minutesAgo?: number) => m('orders_api', state, minutesAgo)

describe('a message that waits', () => {
  it('waits for the turn of a receiver that works', () => {
    expect(line(sent('waiting'), row('orders_web', 'working'), { after_turn_only: true })?.text).toBe(
      'It waits until orders_web finishes its turn.'
    )
    expect(line(sent('waiting'), row('orders_web', 'working'))?.text).toBe(
      'orders_web is working. It gets the message at its next step or when its turn ends.'
    )
  })

  it('is seen by Antigravity at its next turn, also when the hub calls it away', () => {
    for (const state of ['idle', 'away'] as const) {
      expect(line(sent('waiting'), row('orders_web', state, { agent: 'Antigravity' }))).toMatchObject({
        text: 'orders_web sees it at its next turn, because Antigravity does not wake up for a message.',
        broken: false,
        action: 'open'
      })
    }
  })

  it('was not delivered when the receiver has ended, whatever the hub still says', () => {
    for (const state of ['working', 'idle', 'broken'] as const) {
      expect(line(sent('waiting'), row('orders_web', state, { ended: true, terminalId: 'x' }))).toEqual({
        text: 'Not delivered: orders_web has ended.',
        broken: true,
        action: 'start'
      })
    }
    expect(line(sent('waiting'), null)).toEqual({ text: 'Not delivered: orders_web has ended.', broken: true })
  })

  it('does not claim that a session which is away has ended', () => {
    expect(line(sent('waiting'), row('orders_web', 'away'))?.text).toBe(
      'Not delivered yet: orders_web is away. It may have ended.'
    )
  })

  it('has no known reason after a minute with an idle receiver, counted from the Allow', () => {
    const web = row('orders_web', 'idle')
    expect(line(sent('waiting', 2), web)).toMatchObject({
      text: 'Not delivered yet. Ostio does not know why.',
      broken: true
    })
    expect(line(sent('waiting', 0.5), web)).toBeNull()
    expect(line(sent('waiting', 20), web, {}, undefined, { 'orders_api-20': now - 5_000 })).toBeNull()
  })

  it('waits because the conversation is paused', () => {
    expect(line(sent('waiting'), row('orders_web', 'idle'), { stopped: true })?.text).toBe(
      'It waits because this conversation is paused.'
    )
  })
})

describe('while all messages are on hold', () => {
  it('says so at every message that waits, whoever wrote it and wherever it goes', () => {
    const list = [m('orders_api', 'waiting', 9), m('', 'waiting', 8), m('orders_web', 'held', 7), m('orders_api', 'waiting', 6)]
    for (const web of [row('orders_web', 'idle'), row('orders_web', 'idle', { place: 'friend' }), null]) {
      const lines = deliveries(talk(list), { orders_api: row('orders_api', 'idle'), orders_web: web }, {}, now, true)
      expect([...lines]).toEqual(
        ['orders_api-9', '-8', 'orders_api-6'].map((id) => [id, { text: 'Held back. Not delivered yet.', broken: false }])
      )
    }
  })

  it('still says that a message was read', () => {
    const sides = { orders_api: row('orders_api', 'idle'), orders_web: row('orders_web', 'idle') }
    expect(deliveries(talk([sent('read')]), sides, {}, now, true).size).toBe(1)
  })
})

describe('a message that was read', () => {
  it('has no reply yet, with the facts about both agents', () => {
    expect(line(sent('read'), row('orders_web', 'working'))).toEqual({
      text: 'Read. No reply yet. orders_web is working.',
      broken: false,
      action: 'open'
    })
    expect(line(sent('read'), row('orders_web', 'idle'))?.text).toBe('Read. No reply yet. Both agents are idle.')
    expect(line(sent('read'), row('orders_web', 'idle'), {}, row('orders_api', 'working'))?.text).toBe(
      'Read. No reply yet.'
    )
  })

  it('says when it was read, if the hub knows', () => {
    const readAt = (at: string) => line({ ...sent('read'), read_at: at }, row('orders_web', 'working'))?.text
    expect(readAt(new Date(2026, 11, 31, 14, 5).toISOString())).toBe(
      'Read at 14:05. No reply yet. orders_web is working.'
    )
    expect(readAt(new Date(2026, 11, 30, 14, 5).toISOString())).toBe(
      'Read on 30 December, 14:05. No reply yet. orders_web is working.'
    )
    expect(readAt('damaged')).toBe('Read. No reply yet. orders_web is working.')
  })

  it('has no line once it was answered, and only the last one of each side has one', () => {
    const sides = { orders_api: row('orders_api', 'idle'), orders_web: row('orders_web', 'idle') }
    const ids = (messages: Message[]) => [...deliveries(talk(messages), sides, {}, now).keys()]
    expect(ids([m('orders_api', 'read', 9), m('orders_api', 'read', 8)])).toEqual(['orders_api-8'])
    expect(ids([m('orders_api', 'read', 9), m('orders_web', 'read', 8)])).toEqual(['orders_web-8'])
    // The answer that still waits for the user is an answer
    expect(ids([m('orders_api', 'read', 9), m('orders_web', 'held', 8)])).toEqual([])
    expect(ids([m('', 'read', 9)])).toEqual([])
  })

  it('has none for a friend, whose computer does not tell', () => {
    expect(line(sent('sent'), row('orders_web', 'idle'))).toBeNull()
    expect(line(sent('waiting'), row('orders_web', 'away', { place: 'friend' }))).toBeNull()
  })
})

describe('allowedNow', () => {
  it('names the messages that were held and now wait for the receiver', () => {
    const state = (...messages: Message[]) => emptyState({ talks: [talk(messages)] })
    const held = { ...sent('held'), id: '1' }
    expect(allowedNow(state(held), state({ ...held, state: 'waiting' }, { ...sent('waiting'), id: '2' }))).toEqual(['1'])
    expect(allowedNow(null, state({ ...held, state: 'waiting' }))).toEqual([])
  })

  it('names what a release lets go, which did not wait for its receiver before', () => {
    const on = { ...emptyState({ talks: [talk([sent('waiting', 30)])] }), hold: true }
    expect(allowedNow(on, { ...on, hold: false })).toEqual(['orders_api-30'])
    expect(allowedNow(on, on)).toEqual([])
  })
})
