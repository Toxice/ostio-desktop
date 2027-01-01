import { describe, expect, it } from 'vitest'
import { waitingItems } from './waiting'
import { emptyState } from '../../shared/empty-state'
import { makeMessage, makeTalk } from '../../shared/test-data'

describe('waitingItems', () => {
  it('returns empty array when nothing is waiting', () => {
    expect(waitingItems(emptyState())).toEqual([])
  })

  it('groups multiple held messages in one talk into one waiting item and sorts all 3 kinds oldest first', () => {
    const state = emptyState({
      talks: [
        makeTalk({
          id: 'talk-1',
          a: 'auth_fix',
          b: 'api_work',
          state: 'asked',
          hour: 2,
          messages: [
            makeMessage({ id: 'm1', from: 'auth_fix', text: 'first', at: '2026-12-29T10:02:00Z', state: 'held' }),
            makeMessage({ id: 'm2', from: 'auth_fix', text: 'second', at: '2026-12-29T10:03:00Z', state: 'held' }),
            makeMessage({ id: 'm0', from: 'api_work', text: 'old read', at: '2026-12-29T09:00:00Z', state: 'read' })
          ]
        })
      ],
      pending_sends: [
        {
          id: 'send-1',
          from: 'ui_polish',
          to: 'api_work',
          person: '',
          text: 'here are screenshots',
          files: [
            {
              name: 'a.png',
              size: 100,
              sha256: 'abc',
              media_type: 'image/png',
              tier: 'standard'
            },
            {
              name: 'b.png',
              size: 200,
              sha256: 'def',
              media_type: 'image/png',
              tier: 'standard'
            }
          ],
          can_native: true,
          has_warning: false,
          has_gh_cli: false,
          created_at: '2026-12-29T10:05:00Z'
        }
      ],
      requests: [
        {
          id: 'req-1',
          name: 'dana',
          said_name: 'dana',
          address: 'dana.example',
          back_invite: true,
          asked: '2026-12-29T10:01:00Z',
          check: '482-910'
        }
      ]
    })

    const items = waitingItems(state)
    expect(items).toHaveLength(3)
    expect(items.map((i) => i.kind)).toEqual(['connect', 'message', 'files'])
    if (items[1].kind === 'message') {
      expect(items[1].messages.map((m) => m.id)).toEqual(['m1', 'm2'])
    }

    // Old engines without files capability hide pending_sends
    const oldEngineItems = waitingItems(state, { files: false, delivery: false })
    expect(oldEngineItems.map((i) => i.kind)).toEqual(['connect', 'message'])
  })
})
