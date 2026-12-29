// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { registerKeys, type KeyHandlers } from './keys'

function dispatchKey(init: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
}

function makeHandlers(): KeyHandlers {
  return {
    nextWaiting: vi.fn(),
    openJump: vi.fn(),
    toggleSidebar: vi.fn(),
    selectSessionIndex: vi.fn(),
    selectTab: vi.fn(),
    prevSession: vi.fn(),
    nextSession: vi.fn(),
    focusComposer: vi.fn(),
    newSession: vi.fn(),
    nextDiff: vi.fn(),
    prevDiff: vi.fn()
  }
}

describe('registerKeys', () => {
  it('routes app shortcuts on Windows/Linux and ignores single-letter keys', () => {
    const h = makeHandlers()
    const cleanup = registerKeys(h, { isMac: false, isTerminalFocused: () => false })
    try {
      dispatchKey({ key: 'U', ctrlKey: true, shiftKey: true })
      dispatchKey({ key: 'P', ctrlKey: true, shiftKey: true })
      dispatchKey({ key: 'B', ctrlKey: true, shiftKey: true })
      dispatchKey({ key: '3', ctrlKey: true })
      dispatchKey({ key: '2', altKey: true })
      dispatchKey({ key: 'ArrowUp', altKey: true })
      dispatchKey({ key: 'ArrowDown', altKey: true })
      dispatchKey({ key: 'M', ctrlKey: true, shiftKey: true })
      dispatchKey({ key: 'n', ctrlKey: true })
      dispatchKey({ key: 'F7' })
      dispatchKey({ key: 'F7', shiftKey: true })
      // Single letters must never fire anything
      dispatchKey({ key: 'a' })
      dispatchKey({ key: 'y' })
      dispatchKey({ key: 'r' })

      expect(h.nextWaiting).toHaveBeenCalledTimes(1)
      expect(h.openJump).toHaveBeenCalledTimes(1)
      expect(h.toggleSidebar).toHaveBeenCalledTimes(1)
      expect(h.selectSessionIndex).toHaveBeenCalledWith(2)
      expect(h.selectTab).toHaveBeenCalledWith('terminal')
      expect(h.prevSession).toHaveBeenCalledTimes(1)
      expect(h.nextSession).toHaveBeenCalledTimes(1)
      expect(h.focusComposer).toHaveBeenCalledTimes(1)
      expect(h.newSession).toHaveBeenCalledTimes(1)
      expect(h.nextDiff).toHaveBeenCalledTimes(1)
      expect(h.prevDiff).toHaveBeenCalledTimes(1)
    } finally {
      cleanup()
    }
  })

  it('passes Ctrl+N and F7 through when terminal is focused, while keeping Ctrl+Shift+U and Ctrl+Shift+M active', () => {
    const h = makeHandlers()
    const cleanup = registerKeys(h, { isMac: false, isTerminalFocused: () => true })
    try {
      dispatchKey({ key: 'n', ctrlKey: true })
      dispatchKey({ key: 'F7' })
      dispatchKey({ key: 'U', ctrlKey: true, shiftKey: true })
      dispatchKey({ key: 'M', ctrlKey: true, shiftKey: true })

      expect(h.newSession).not.toHaveBeenCalled()
      expect(h.nextDiff).not.toHaveBeenCalled()
      expect(h.nextWaiting).toHaveBeenCalledTimes(1)
      expect(h.focusComposer).toHaveBeenCalledTimes(1)
    } finally {
      cleanup()
    }
  })

  it('uses Cmd instead of Ctrl on macOS outside the terminal', () => {
    const h = makeHandlers()
    const cleanup = registerKeys(h, { isMac: true, isTerminalFocused: () => false })
    try {
      dispatchKey({ key: 'P', metaKey: true, shiftKey: true })
      dispatchKey({ key: '1', metaKey: true })
      dispatchKey({ key: 'n', metaKey: true })

      expect(h.openJump).toHaveBeenCalledTimes(1)
      expect(h.selectSessionIndex).toHaveBeenCalledWith(0)
      expect(h.newSession).toHaveBeenCalledTimes(1)
    } finally {
      cleanup()
    }
  })
})
