import { describe, expect, it, vi } from 'vitest'
import { createBridgeHandlers, BRIDGE_METHODS } from './ipc'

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
      'startTerminal',
      'writeTerminal',
      'resizeTerminal',
      'stopTerminal',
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
      method: 'GET' | 'POST',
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
