import type { TabId } from './state/store'

export interface KeyHandlers {
  nextWaiting: () => void
  openJump: () => void
  toggleSidebar: () => void
  selectSessionIndex: (index: number) => void
  selectTab: (tab: TabId) => void
  prevSession: () => void
  nextSession: () => void
  focusComposer: () => void
  newSession: () => void
  nextDiff?: () => void
  prevDiff?: () => void
}

export interface RegisterKeysOptions {
  isMac?: boolean
  isTerminalFocused?: () => boolean
}

function defaultIsMac(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
}

function defaultIsTerminalFocused(): boolean {
  const el = document.activeElement
  return Boolean(el && el.closest('[data-terminal-host="true"]'))
}

export function registerKeys(
  handlers: KeyHandlers,
  options: RegisterKeysOptions = {}
): () => void {
  const isMac = options.isMac ?? defaultIsMac()
  const isTerminalFocused = options.isTerminalFocused ?? defaultIsTerminalFocused

  const onKeyDown = (event: KeyboardEvent) => {
    const inTerminal = isTerminalFocused()
    // On Mac, Cmd replaces Ctrl except inside the terminal (Design 2.6)
    const primaryMod = isMac && !inTerminal ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
    const key = event.key
    const lower = key.toLowerCase()

    // Shortcuts that ALWAYS work, even while the terminal has focus:
    if (primaryMod && event.shiftKey && !event.altKey) {
      if (lower === 'u') {
        event.preventDefault()
        handlers.nextWaiting()
        return
      }
      if (lower === 'p') {
        event.preventDefault()
        handlers.openJump()
        return
      }
      if (lower === 'b') {
        event.preventDefault()
        handlers.toggleSidebar()
        return
      }
      if (lower === 'm') {
        event.preventDefault()
        handlers.focusComposer()
        return
      }
    }

    if (primaryMod && !event.shiftKey && !event.altKey && key >= '1' && key <= '9') {
      event.preventDefault()
      handlers.selectSessionIndex(Number(key) - 1)
      return
    }

    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (key === '1') {
        event.preventDefault()
        handlers.selectTab('messages')
        return
      }
      if (key === '2') {
        event.preventDefault()
        handlers.selectTab('terminal')
        return
      }
      if (key === '3') {
        event.preventDefault()
        handlers.selectTab('diff')
        return
      }
      if (key === 'ArrowUp') {
        event.preventDefault()
        handlers.prevSession()
        return
      }
      if (key === 'ArrowDown') {
        event.preventDefault()
        handlers.nextSession()
        return
      }
    }

    // Shortcuts that go to the terminal when it has focus:
    if (inTerminal) return

    if (primaryMod && !event.shiftKey && !event.altKey && lower === 'n') {
      event.preventDefault()
      handlers.newSession()
      return
    }

    if (key === 'F7' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      if (event.shiftKey) {
        handlers.prevDiff?.()
      } else {
        handlers.nextDiff?.()
      }
    }
  }

  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
