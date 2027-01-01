import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPoller, mergeState, nextPollDelay } from './poll'
import { EngineError } from './find'
import { emptyState } from '../../../test/fake-engine'
import type { Connection, EngineState } from '../../shared/types'
import { makeMessage, makeSession, makeTalk } from '../../shared/test-data'

afterEach(() => {
  vi.useRealTimers()
})

describe('nextPollDelay', () => {
  it('uses 500ms when focused or when something is waiting, and 2500ms otherwise', () => {
    const quiet = emptyState()
    expect(nextPollDelay(true, quiet)).toBe(500)
    expect(nextPollDelay(false, quiet)).toBe(2500)
    expect(nextPollDelay(false, null)).toBe(2500)

    const withHeld = emptyState({
      talks: [
        makeTalk({
          id: 't1',
          a: 'a',
          b: 'b',
          state: 'asked',
          messages: [makeMessage({ id: 'm1', from: 'a', text: 'hi', at: '2026-12-29T10:00:00Z', state: 'held' })]
        })
      ]
    })
    expect(nextPollDelay(false, withHeld)).toBe(500)

    const withRequest = emptyState({
      requests: [
        {
          id: 'r1',
          name: 'dana',
          said_name: 'dana',
          address: 'dana.example',
          back_invite: false,
          asked: '2026-12-29T10:00:00Z'
        }
      ]
    })
    expect(nextPollDelay(false, withRequest)).toBe(500)

    const withFile = emptyState({
      pending_sends: [
        {
          id: 'p1',
          from: 'ui',
          to: 'api',
          person: '',
          text: '',
          files: [],
          can_native: true,
          has_warning: false,
          has_gh_cli: false,
          created_at: '2026-12-29T10:00:00Z'
        }
      ]
    })
    expect(nextPollDelay(false, withFile)).toBe(500)
  })
})

describe('mergeState', () => {
  it('preserves exact object identity for unchanged slices and items', () => {
    const s1 = makeSession({
      id: 'claude:1',
      name: 'api_work',
      folder: '/repo/api',
      status: 'working',
      seen: '2026-12-29T10:00:00Z'
    })
    const t1 = makeTalk({
      id: 'talk-1',
      a: 'api_work',
      b: 'ui_polish',
      state: 'open',
      hour: 2,
      messages: [
        makeMessage({ id: 'm1', from: 'api_work', text: 'hello', at: '2026-12-29T10:00:00Z', state: 'read' })
      ]
    })
    const prev = emptyState({ sessions: [s1], talks: [t1] })

    const next = emptyState({
      sessions: [{ ...s1 }],
      talks: [
        {
          ...t1,
          messages: [
            { ...t1.messages[0] },
            makeMessage({ id: 'm2', from: 'ui_polish', text: 'hi', at: '2026-12-29T10:01:00Z', state: 'read' })
          ]
        }
      ]
    })

    const merged = mergeState(prev, next)
    expect(merged.sessions).toBe(prev.sessions)
    expect(merged.sessions[0]).toBe(prev.sessions[0])
    expect(merged.remote).toBe(prev.remote)
    expect(merged.talks).not.toBe(prev.talks)
    expect(merged.talks[0].messages[0]).toBe(prev.talks[0].messages[0])
    expect(merged.talks[0].messages[1].id).toBe('m2')

    // Fully identical state returns exact previous root reference
    const same = mergeState(merged, structuredClone(merged))
    expect(same).toBe(merged)
  })

  it('passes on that a permission was given or taken back', () => {
    const state = (o: object) => emptyState({ talks: [makeTalk(o)] })
    const before = state({ allowed: false })
    const given = mergeState(before, state({ allowed: true, allowed_at: '2026-12-29T10:00:00Z' }))
    expect(given.talks[0]).toMatchObject({ allowed: true, allowed_at: '2026-12-29T10:00:00Z' })
    expect(mergeState(given, before).talks[0].allowed).toBe(false)
  })

  it('passes on that all messages are on hold, and nothing from a hub that cannot hold', () => {
    expect('hold' in mergeState(emptyState(), { ...emptyState(), door: 'x' })).toBe(false)
    const held = mergeState(emptyState({ hold: false }), emptyState({ hold: true }))
    expect(held.hold).toBe(true)
    expect(mergeState(held, emptyState({ hold: false })).hold).toBe(false)
  })
})

describe('createPoller', () => {
  it('polls at 500ms focused, 2500ms blurred, supports immediate triggerNow, and reports stopped on 401/disconnect', async () => {
    vi.useFakeTimers()

    let focused = true
    let fetchCount = 0
    let failWith: Error | null = null
    const currentState = emptyState()

    const connections: Connection[] = []
    const states: EngineState[] = []

    const poller = createPoller({
      fetchState: async () => {
        fetchCount++
        if (failWith) throw failWith
        return structuredClone(currentState)
      },
      isFocused: () => focused,
      onState: (s) => states.push(s),
      onConnection: (c) => connections.push(c)
    })

    poller.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchCount).toBe(1)
    expect(connections[connections.length - 1]).toBe('running')

    // Focused -> next poll at 500ms
    await vi.advanceTimersByTimeAsync(499)
    expect(fetchCount).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchCount).toBe(2)

    // Blurred and nothing waiting -> next poll at 2500ms
    focused = false
    poller.reschedule()
    await vi.advanceTimersByTimeAsync(2499)
    expect(fetchCount).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchCount).toBe(3)

    // Immediate refetch after local action
    await poller.triggerNow()
    expect(fetchCount).toBe(4)

    // 401 sets connection to stopped
    failWith = new EngineError('unauthorized', 'Unauthorized', 'Reconnect')
    await poller.triggerNow()
    expect(connections[connections.length - 1]).toBe('stopped')

    // Connection refused also keeps stopped
    failWith = new EngineError('engine_stopped', 'Ostio is not running.', '')
    await poller.triggerNow()
    expect(connections[connections.length - 1]).toBe('stopped')

    poller.stop()
  })
})
