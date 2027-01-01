import { describe, expect, it } from 'vitest'
import { latestVisibleMessageId, shouldClearUnread, unreadCount } from './unread'
import type { Talk } from '../../shared/types'
import { makeMessage, makeTalk } from '../../shared/test-data'

function talkOf(ids: Array<{ id: string; state?: string }>): Talk {
  return makeTalk({
    id: 'talk-1',
    a: 'api_work',
    b: 'ui_polish',
    state: 'open',
    hour: ids.length,
    messages: ids.map((item, idx) => makeMessage({
      id: item.id,
      from: idx % 2 === 0 ? 'api_work' : 'ui_polish',
      text: `msg ${item.id}`,
      at: `2026-12-29T10:${String(idx).padStart(2, '0')}:00Z`,
      state: item.state ?? 'read'
    }))
  })
}

describe('unread calculation', () => {
  it('counts only visible messages after lastSeenId and excludes held/refused messages', () => {
    const talk = talkOf([
      { id: 'm1', state: 'read' },
      { id: 'm2', state: 'waiting' },
      { id: 'm3', state: 'held' },
      { id: 'm4', state: 'refused' },
      { id: 'm5', state: 'sent' }
    ])

    expect(latestVisibleMessageId(talk)).toBe('m5')
    expect(unreadCount(talk, undefined)).toBe(3)
    expect(unreadCount(talk, 'm1')).toBe(2)
    expect(unreadCount(talk, 'm2')).toBe(1)
    expect(unreadCount(talk, 'm5')).toBe(0)
  })

  it('counts all visible messages when lastSeenId is no longer in the 100-message window', () => {
    const talk = talkOf(
      Array.from({ length: 100 }, (_, i) => ({ id: `m${i + 50}`, state: 'read' }))
    )
    expect(unreadCount(talk, 'm1')).toBe(100)
  })

  it('clears unread only when window is focused, talk is open, and list is at bottom', () => {
    expect(shouldClearUnread({ focused: true, isOpenTalk: true, atBottom: true })).toBe(true)
    expect(shouldClearUnread({ focused: false, isOpenTalk: true, atBottom: true })).toBe(false)
    expect(shouldClearUnread({ focused: true, isOpenTalk: false, atBottom: true })).toBe(false)
    expect(shouldClearUnread({ focused: true, isOpenTalk: true, atBottom: false })).toBe(false)
  })
})
