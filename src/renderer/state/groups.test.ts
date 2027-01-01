import { describe, expect, it } from 'vitest'
import { groupsOf } from './groups'
import type { Message, Talk } from '../../shared/types'
import { makeMessage, makeTalk } from '../../shared/test-data'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 29, 10, minute)).toISOString()
const m = (from: string, text: string, minute: number, state = 'read'): Message => makeMessage({
  id: `${from}${text}${minute}`,
  from,
  text,
  at: at(minute),
  state
})
const talk = (b: string, messages: Message[], a = 'api'): Talk => makeTalk({
  id: `t-${b}`,
  a,
  b,
  state: 'open',
  messages
})
const Q = 'Do you still use it?'
const states = (talks: Talk[]) =>
  groupsOf('api', talks).map((g) => g.to.map((t) => [t.name, t.state, t.answer]))

describe('groupsOf', () => {
  it('puts the same text to several sessions within 10 minutes together, with the state of each', () => {
    const talks = [
      talk('web', [m('api', Q, 1), m('web', 'No.', 3), m('web', 'Really not.', 4)]),
      talk('docs', [m('api', Q, 2, 'waiting')]),
      talk('mobile', [m('api', Q, 10, 'held')]),
      talk('old', [m('old', 'Hello', 0), m('api', Q, 5)]),
      talk('no', [m('api', Q, 6, 'refused')])
    ]
    expect(states(talks)).toEqual([
      [
        ['web', 'answered', 'No.'],
        ['docs', 'delivered', undefined],
        ['old', 'read', undefined],
        ['no', 'refused', undefined],
        ['mobile', 'waits', undefined]
      ]
    ])
    expect(groupsOf('api', talks)[0]).toMatchObject({ text: Q, at: at(1) })
  })

  it('is not made of one receiver, of messages far apart, or of what others wrote', () => {
    expect(states([talk('web', [m('api', Q, 1), m('api', Q, 2)])])).toEqual([])
    expect(states([talk('web', [m('api', Q, 1)]), talk('docs', [m('api', Q, 12)])])).toEqual([])
    expect(states([talk('web', [m('web', Q, 1)]), talk('docs', [m('docs', Q, 1)])])).toEqual([])
  })

  it('counts only an answer that came after the question and was not held or refused', () => {
    const talks = [
      talk('web', [m('web', 'Before', 0), m('api', Q, 1)]),
      talk('docs', [m('api', Q, 1), m('docs', 'Held', 2, 'held')])
    ]
    expect(states(talks)[0].map((x) => x[1])).toEqual(['read', 'read'])
  })

  it('makes two groups of the same question asked again later, newest last', () => {
    const talks = [
      talk('web', [m('api', Q, 1), m('api', Q, 40)]),
      talk('docs', [m('api', Q, 2), m('api', Q, 41)])
    ]
    expect(groupsOf('api', talks).map((g) => g.at)).toEqual([at(1), at(40)])
  })
})
