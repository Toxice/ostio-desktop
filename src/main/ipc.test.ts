import { describe, expect, it, vi } from 'vitest'
import { createBridgeHandlers, registerIpcHandlers, BRIDGE_METHODS } from './ipc'
import { createClient } from './engine/client'
import { EngineError } from './engine/find'
import { emptyState, startFakeEngine } from '../../test/fake-engine'
import type { FileRef, Message } from '../shared/types'
import { makeMessage, makeTalk } from '../shared/test-data'

const electron = vi.hoisted(() => ({
  handlers: [] as string[],
  exposed: [] as Array<[string, Record<string, () => unknown>]>,
  invoke: vi.fn<(channel: string) => void>()
}))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string) => electron.handlers.push(channel) },
  ipcRenderer: { invoke: electron.invoke },
  contextBridge: {
    exposeInMainWorld: (name: string, api: Record<string, () => unknown>) => electron.exposed.push([name, api])
  },
  BrowserWindow: {},
  dialog: {},
  Menu: {},
  shell: {}
}))

describe('IPC bridge handlers and argument validation', () => {
  it('gives the window one handler per method of the bridge, and nothing else', async () => {
    await import('../preload/index')
    registerIpcHandlers({} as Parameters<typeof registerIpcHandlers>[0])
    expect([...electron.handlers].sort()).toEqual(BRIDGE_METHODS.map((m) => `ostio:${m}`).sort())

    const [name, bridge] = electron.exposed[0]
    expect(electron.exposed).toHaveLength(1)
    expect(name).toBe('ostio')
    const events = ['onState', 'onConnection', 'onTerminals', 'onTerminalData', 'onOpenWaiting']
    expect(Object.keys(bridge).sort()).toEqual([...BRIDGE_METHODS, ...events].sort())

    for (const method of BRIDGE_METHODS) {
      electron.invoke.mockClear()
      bridge[method]()
      expect(electron.invoke.mock.calls.map((c) => c[0])).toEqual([`ostio:${method}`])
    }
  })

  it('rejects wrong argument types and path-traversal IDs in the main process', async () => {
    const call = vi.fn(async () => ({})) as unknown as <T = unknown>(
      method: 'GET' | 'POST' | 'DELETE',
      path: string,
      body?: unknown
    ) => Promise<T>
    const triggerNow = vi.fn(async () => {})
    const restart = vi.fn(async () => {})
    const handlers = createBridgeHandlers({ call, triggerNow, restart })

    // Invalid talk ID with traversal characters
    const badId = await handlers.allow('../secret', ['m1'])
    expect(badId.ok).toBe(false)
    expect(call).not.toHaveBeenCalled()

    // Empty seen array rejected
    const emptySeen = await handlers.allow('talk-1', [])
    expect(emptySeen.ok).toBe(false)
    expect(call).not.toHaveBeenCalled()

    // Wrong type for seen items
    const badSeen = await handlers.allow('talk-1', [123 as unknown as string])
    expect(badSeen.ok).toBe(false)

    // Wrong type for setAfterTurn
    const badBool = await handlers.setAfterTurn('talk-1', 'yes' as unknown as boolean)
    expect(badBool.ok).toBe(false)

    expect((await handlers.takeBack('../secret')).ok).toBe(false)
    expect((await handlers.askEachTime('../secret', true)).ok).toBe(false)
    expect((await handlers.askEachTime('talk-1', undefined as unknown as boolean)).ok).toBe(false)
    const badHold = await handlers.setHold(undefined as unknown as boolean)
    expect(badHold.ok).toBe(false)
    expect(call).not.toHaveBeenCalled()

    // Invalid file mode
    const badMode = await handlers.chooseFiles('send-1', { mode: 'ftp' as 'native' })
    expect(badMode.ok).toBe(false)

    // Invalid confirmRequest form
    const badForm = await handlers.confirmRequest('req-1', {
      allowed: 'not-array' as unknown as string[],
      sessions: [],
      per_hour: 60,
      back: false
    })
    expect(badForm.ok).toBe(false)

    // Valid allow calls POST /api/talks/talk-1/allow and triggers refetch
    const ok = await handlers.allow('talk-1', ['m1', 'm2'])
    expect(ok).toEqual({ ok: true })
    expect(call).toHaveBeenCalledWith('POST', '/api/talks/talk-1/allow', { seen: ['m1', 'm2'] })
    expect(triggerNow).toHaveBeenCalledTimes(1)
  })
})

describe('what each action asks of the hub', () => {
  type Handlers = ReturnType<typeof createBridgeHandlers>
  const form = { allowed: ['ask'], sessions: ['claude:1'], per_hour: 60, back: true }

  it.each<[string, (h: Handlers) => Promise<unknown>, string, unknown]>([
    ['allow', (h) => h.allow('t1', ['m1']), 'POST /api/talks/t1/allow', { seen: ['m1'] }],
    ['allowEach', (h) => h.allowEach('t1', ['m1']), 'POST /api/talks/t1/each', { seen: ['m1'] }],
    ['refuse', (h) => h.refuse('t1'), 'POST /api/talks/t1/refuse', {}],
    ['pause', (h) => h.pause('t1'), 'POST /api/talks/t1/pause', {}],
    ['goOn', (h) => h.goOn('t1'), 'POST /api/talks/t1/go_on', {}],
    ['setAfterTurn', (h) => h.setAfterTurn('t1', true), 'POST /api/talks/t1/delivery', { after_turn_only: true }],
    ['setHold', (h) => h.setHold(true), 'POST /api/hold', { on: true }],
    ['takeBack', (h) => h.takeBack('t1'), 'POST /api/talks/t1/take_back', {}],
    ['askEachTime', (h) => h.askEachTime('t1', false), 'POST /api/talks/t1/ask', { each_time: false }],
    ['write', (h) => h.write('t1', 'hi'), 'POST /api/talks/t1/write', { text: 'hi' }],
    [
      'chooseFiles',
      (h) => h.chooseFiles('f1', { mode: 's3', profile: 'p', remember: true }),
      'POST /api/files/pending/f1/choose',
      { mode: 's3', profile: 'p', remember: true }
    ],
    ['confirmRequest', (h) => h.confirmRequest('r1', form), 'POST /api/requests/r1/confirm', form],
    ['refuseRequest', (h) => h.refuseRequest('r1'), 'POST /api/requests/r1/refuse', {}],
    ['closeSession', (h) => h.closeSession({ sessionId: 'claude:1' }), 'DELETE /api/sessions/claude%3A1', undefined]
  ])('%s', async (_name, act, route, body) => {
    const fake = await startFakeEngine()
    try {
      const { call } = createClient(fake.dir)
      const handlers = createBridgeHandlers({ call, triggerNow: async () => {}, restart: async () => {} })
      expect(await act(handlers)).toEqual({ ok: true })
      expect(fake.calls.map((c) => [`${c.method} ${c.path}`, c.body])).toEqual([[route, body]])
    } finally {
      await fake.stop()
    }
  })
})

describe('closing a session', () => {
  function setup(hub: () => unknown = () => ({})) {
    const order: string[] = []
    const handlers = createBridgeHandlers({
      call: (async (method: string, path: string) => {
        order.push(`${method} ${path}`)
        return hub()
      }) as never,
      triggerNow: async () => {},
      restart: async () => {},
      closeTerminal: async (id) => {
        order.push(`terminal ${id}`)
      }
    })
    return { order, handlers }
  }
  const failing = (code: string, message: string, fix: string) => () => {
    throw new EngineError(code, message, fix)
  }

  it('stops the terminal first, then the sharing', async () => {
    const { order, handlers } = setup()
    expect(await handlers.closeSession({ terminalId: 't1', sessionId: 'claude:ab' })).toEqual({ ok: true })
    expect(order).toEqual(['terminal t1', 'DELETE /api/sessions/claude%3Aab'])
  })

  it('refuses a target without a usable id and does nothing', async () => {
    const { order, handlers } = setup()
    for (const target of [{}, { terminalId: 't1', sessionId: 'claude:a b' }, { sessionId: '../x' }, null]) {
      expect(await handlers.closeSession(target as never)).toMatchObject({ ok: false })
    }
    expect(order).toEqual([])
  })

  it('treats a session that is not shared any more as closed', async () => {
    const { handlers } = setup(failing('not_shared', 'not shared', ''))
    expect(await handlers.closeSession({ terminalId: 't1', sessionId: 'claude:1' })).toEqual({ ok: true })
  })

  it('says when the terminal is closed but the hub could not be told', async () => {
    const { order, handlers } = setup(failing('engine_stopped', 'The Ostio hub is not running.', 'x'))
    expect(await handlers.closeSession({ terminalId: 't1', sessionId: 'claude:1' })).toEqual({
      ok: false,
      message: 'The session is closed, but it is still shared in Ostio.',
      fix: 'Start the hub again, then select Stop sharing.'
    })
    expect(order[0]).toBe('terminal t1')
  })

  it('gives the error of the hub when only the sharing was to stop', async () => {
    const { handlers } = setup(failing('engine_stopped', 'The Ostio hub is not running.', 'Start it.'))
    expect(await handlers.closeSession({ sessionId: 'claude:1' })).toEqual({
      ok: false,
      message: 'The Ostio hub is not running.',
      fix: 'Start it.'
    })
  })
})

describe('reading a file of a waiting message', () => {
  const file = (id: string, local_path?: string): FileRef => ({
    id,
    name: 'a.ts',
    size: 1,
    sha256: '',
    media_type: 'text/plain',
    tier: 'standard',
    transport: local_path ? 'local' : 'relay',
    local_path
  })
  const message = (id: string, state: string, attachments: FileRef[]): Message => makeMessage({
    id,
    from: 'a',
    text: 'x',
    at: '2026-12-29T10:00:00Z',
    state,
    attachments
  })
  const handlers = createBridgeHandlers({
    call: (async () => ({})) as never,
    triggerNow: async () => {},
    restart: async () => {},
    getState: () =>
      emptyState({
        talks: [
          makeTalk({
            id: 't1',
            a: 'a',
            b: 'b',
            state: 'asked',
            messages: [
              message('held', 'held', [file('f1', __filename), file('far')]),
              message('old', 'read', [file('f2', __filename)])
            ]
          })
        ]
      })
  })

  it('reads the file that the hub named, and no other', async () => {
    expect(await handlers.previewAttachment('held', 'f1')).toMatchObject({ ok: true, text: expect.stringContaining('previewAttachment') })
    for (const [m, f] of [['held', 'f2'], ['old', 'f2'], ['held', __filename], [null, 'f1']]) {
      expect(await handlers.previewAttachment(m as string, f as string)).toMatchObject({
        ok: false,
        message: 'This file is not in a waiting message.'
      })
    }
  })

  it('says that the file of a friend is not here yet', async () => {
    expect(await handlers.previewAttachment('held', 'far')).toMatchObject({
      ok: false,
      message: 'This file is still on the other computer.'
    })
  })
})
