import { describe, expect, it, vi } from 'vitest'
import { createNotifier, decideWindowCloseAction, newWaiting, notificationText } from './notify'
import type { Waiting } from '../shared/waiting'
import { makeMessage, makeTalk } from '../shared/test-data'

function makeMessageWaiting(id: string, from: string, to: string, secretBody: string): Waiting {
  return {
    kind: 'message',
    id: `message:${id}`,
    at: '2026-12-29T10:00:00Z',
    talk: makeTalk({
      id,
      a: from,
      b: to,
      state: 'asked',
      messages: []
    }),
    messages: [
      makeMessage({ id: 'm1', from, text: secretBody, at: '2026-12-29T10:00:00Z', state: 'held' })
    ]
  }
}

describe('newWaiting and notificationText', () => {
  it('returns only newly added waiting items', () => {
    const a = makeMessageWaiting('t1', 'auth_fix', 'api_work', 'secret 1')
    const b = makeMessageWaiting('t2', 'ui_polish', 'api_work', 'secret 2')

    expect(newWaiting([a], [a, b]).map((w) => w.id)).toEqual(['message:t2'])
    expect(newWaiting([a, b], [a, b])).toEqual([])
    expect(newWaiting([a, b], [b])).toEqual([])
  })

  it('names who asks and never includes message body text', () => {
    const secret = 'SUPER_SECRET_TOKEN_XYZ_987'
    const msgItem = makeMessageWaiting('t1', 'auth_fix', 'api_work', secret)
    const msgText = notificationText(msgItem)
    expect(msgText).toContain('auth_fix')
    expect(msgText).not.toContain(secret)

    const fileItem: Waiting = {
      kind: 'files',
      id: 'files:s1',
      at: '2026-12-29T10:00:00Z',
      send: {
        id: 's1',
        from: 'ui_polish',
        to: 'api_work',
        person: '',
        text: secret,
        files: [
          { name: 'a.png', size: 10, sha256: '1', media_type: 'image/png', tier: 'standard' },
          { name: 'b.png', size: 20, sha256: '2', media_type: 'image/png', tier: 'standard' }
        ],
        can_native: true,
        has_warning: false,
        has_gh_cli: false,
        created_at: '2026-12-29T10:00:00Z'
      }
    }
    const fileText = notificationText(fileItem)
    expect(fileText).toContain('ui_polish')
    expect(fileText).not.toContain(secret)

    const connectItem: Waiting = {
      kind: 'connect',
      id: 'connect:r1',
      at: '2026-12-29T10:00:00Z',
      request: {
        id: 'r1',
        name: 'dana',
        said_name: 'dana',
        address: 'dana.example',
        back_invite: false,
        asked: '2026-12-29T10:00:00Z'
      }
    }
    expect(notificationText(connectItem)).toContain('dana')
  })
})

describe('createNotifier', () => {
  it('does not notify for initial items or while focused, and notifies once for new blurred items', () => {
    let focused = false
    const shown: Array<{ title: string; body: string; item: Waiting }> = []
    const onClick = vi.fn()

    const notifier = createNotifier({
      isFocused: () => focused,
      isEnabled: () => true,
      onClick,
      show: (title, body, item) => shown.push({ title, body, item })
    })

    const existing = makeMessageWaiting('t1', 'auth_fix', 'api_work', 'initial secret')
    // App start: already waiting items must NOT notify
    notifier.update([existing])
    expect(shown).toHaveLength(0)

    // Window focused: new waiting item must NOT notify
    focused = true
    const second = makeMessageWaiting('t2', 'db_schema', 'api_work', 'focused secret')
    notifier.update([existing, second])
    expect(shown).toHaveLength(0)

    // Window blurred: new waiting item notifies once with safe text
    focused = false
    const third = makeMessageWaiting('t3', 'ui_polish', 'api_work', 'blurred secret')
    notifier.update([existing, second, third])
    expect(shown).toHaveLength(1)
    expect(shown[0].body).toContain('ui_polish')
    expect(shown[0].body).not.toContain('blurred secret')

    // Polling the same items again does not re-notify
    notifier.update([existing, second, third])
    expect(shown).toHaveLength(1)
  })
})

describe('decideWindowCloseAction', () => {
  it('quits when no terminals run, hides when tray is available, and confirms when tray is unavailable', () => {
    expect(
      decideWindowCloseAction({ hasRunningTerminals: false, trayAvailable: true, closeTo: 'tray' })
    ).toBe('quit')
    expect(
      decideWindowCloseAction({ hasRunningTerminals: true, trayAvailable: true, closeTo: 'tray' })
    ).toBe('hide')
    expect(
      decideWindowCloseAction({ hasRunningTerminals: true, trayAvailable: false, closeTo: 'tray' })
    ).toBe('confirm-quit')
    expect(
      decideWindowCloseAction({ hasRunningTerminals: true, trayAvailable: true, closeTo: 'quit' })
    ).toBe('confirm-quit')
  })
})
