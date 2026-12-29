import { describe, expect, it, vi } from 'vitest'
import { createBridgeHandlers, BRIDGE_METHODS } from './ipc'
import { EngineError } from './engine/find'

describe('IPC bridge handlers and argument validation', () => {
  it('exposes only named action methods and no raw path or URL method', () => {
    const allowed = [
      'restartEngine',
      'allow',
      'allowEach',
      'refuse',
      'pause',
      'goOn',
      'setAfterTurn',
      'write',
      'chooseFiles',
      'confirmRequest',
      'refuseRequest',
      'getSettings',
      'saveSettings',
      'availableAgents',
      'agentLinks',
      'connectAgent',
      'disconnectAgent',
      'startTerminal',
      'writeTerminal',
      'resizeTerminal',
      'closeSession',
      'getTerminalBuffer',
      'pickFolder',
      'openExternalTerminal',
      'openExternalUrl',
      'gitChanges',
      'gitFileDiff',
      'showSessionMenu'
    ]
    expect([...BRIDGE_METHODS].sort()).toEqual([...allowed].sort())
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
