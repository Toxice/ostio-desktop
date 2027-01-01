import { describe, expect, it } from 'vitest'
import { messageBefore } from './before'
import type { Message, Talk } from '../../shared/types'
import { makeMessage, makeTalk } from '../../shared/test-data'

const m = (id: string, minute: number, state: string, from = 'a'): Message =>
  makeMessage({
    id,
    from,
    text: id,
    at: `2026-12-29T10:${String(minute).padStart(2, '0')}:00Z`,
    state
  })
const talk = (messages: Message[]): Talk => makeTalk({ a: 'a', b: 'b', messages })
const before = (messages: Message[]) =>
  messageBefore(talk(messages), messages.filter((x) => x.state === 'held'))

describe('messageBefore', () => {
  it('is the last message before the first one that waits', () => {
    expect(before([m('1', 1, 'read'), m('2', 2, 'read', 'b'), m('3', 3, 'held'), m('4', 4, 'held')])?.id).toBe('2')
  })

  it('leaves out what was refused, and what came later', () => {
    expect(before([m('1', 1, 'read'), m('2', 2, 'refused'), m('3', 3, 'held'), m('4', 4, 'waiting', '')])?.id).toBe('1')
  })

  it('can be a message of the user', () => {
    expect(before([m('1', 1, 'read'), m('2', 2, 'read', ''), m('3', 3, 'held')])?.from).toBe('')
  })

  it('is null for the first message of a conversation', () => {
    expect(before([m('1', 1, 'held'), m('2', 2, 'held')])).toBeNull()
  })
})
