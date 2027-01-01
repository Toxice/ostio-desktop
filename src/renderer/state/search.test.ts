import { describe, expect, it } from 'vitest'
import { searchMessages } from './search'
import type { Message, Talk } from '../../shared/types'
import { makeMessage, makeTalk } from '../../shared/test-data'

const m = (id: string, from: string, text: string, minute: number, state = 'read'): Message =>
  makeMessage({ id, from, text, at: new Date(Date.UTC(2026, 11, 29, 10, minute)).toISOString(), state })
const talk = (id: string, a: string, b: string, messages: Message[]): Talk =>
  makeTalk({ id, a, b, messages })

describe('searchMessages', () => {
  const talks = [
    talk('t1', 'orders_api', 'orders_web', [
      m('1', 'orders_web', 'Which date format?', 1),
      m('2', 'orders_api', 'The DATE\u202E Format is ISO.', 5),
      m('3', 'orders_api', 'date format, not allowed yet', 6, 'held'),
      m('4', 'orders_api', 'date format, refused', 7, 'refused')
    ]),
    talk('t2', 'docs', 'orders_api', [m('5', '', 'Keep the date format.', 3)])
  ]

  it('finds text in all conversations, newest first, and says to whom it went', () => {
    expect(searchMessages(talks, ' date format ').map((r) => [r.talkId, r.message.id, r.to])).toEqual([
      ['t1', '2', 'orders_web'],
      ['t2', '5', 'docs and orders_api'],
      ['t1', '1', 'orders_api']
    ])
  })

  it('finds nothing for an empty text', () => {
    expect(searchMessages(talks, '  ')).toEqual([])
  })

  it('gives at most 200', () => {
    const many = talk('t', 'a', 'b', Array.from({ length: 300 }, (_, i) => m(`${i}`, 'a', 'x', i)))
    const found = searchMessages([many], 'x')
    expect(found).toHaveLength(200)
    expect(found[0].message.id).toBe('299')
  })
})
