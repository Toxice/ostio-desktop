import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { WebLinksAddon } from '@xterm/addon-web-links'
import '@xterm/xterm/css/xterm.css'
import { Button } from '../../ui/Button'
import { terminalTheme } from './terminal-theme'

export interface TerminalTabProps {
  terminalId?: string
  folder: string
  theme: 'dark' | 'light'
  terminalAlwaysDark?: boolean
}

function isAppShortcutWhileInTerminal(event: KeyboardEvent): boolean {
  const key = event.key
  const lower = key.toLowerCase()
  const ctrlOnly = event.ctrlKey && !event.metaKey
  if (ctrlOnly && event.shiftKey && !event.altKey) {
    return lower === 'u' || lower === 'p' || lower === 'b' || lower === 'm'
  }
  if (ctrlOnly && !event.shiftKey && !event.altKey && key >= '1' && key <= '9') {
    return true
  }
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    return key === '1' || key === '2' || key === '3' || key === 'ArrowUp' || key === 'ArrowDown'
  }
  return false
}

export function TerminalTab({
  terminalId,
  folder,
  theme,
  terminalAlwaysDark = false
}: TerminalTabProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const effectiveTheme: 'dark' | 'light' = terminalAlwaysDark ? 'dark' : theme

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = terminalTheme(effectiveTheme)
    }
  }, [effectiveTheme])

  useEffect(() => {
    if (!terminalId || !hostRef.current) return
    const container = hostRef.current
    container.innerHTML = ''

    const term = new Terminal({
      scrollback: 5000,
      fontFamily: '"Cascadia Mono", ui-monospace, "SF Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.4,
      cursorBlink: false,
      screenReaderMode: true,
      theme: terminalTheme(effectiveTheme)
    })

    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)

    const webLinksAddon = new WebLinksAddon((event, uri) => {
      if (!event.ctrlKey && !event.metaKey) return
      try {
        const parsed = new URL(uri)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          void window.actum?.openExternalUrl(parsed.toString())
        }
      } catch {
        // Ignore malformed URLs
      }
    })
    term.loadAddon(webLinksAddon)

    term.attachCustomKeyEventHandler((event) => {
      if (isAppShortcutWhileInTerminal(event)) {
        return false
      }
      return true
    })

    term.open(container)
    termRef.current = term

    // Prefer WebGL renderer, fall back cleanly to default renderer if WebGL fails
    try {
      const webgl = new WebglAddon()
      webgl.onContextLoss(() => {
        webgl.dispose()
      })
      term.loadAddon(webgl)
    } catch {
      // Fallback to default xterm renderer
    }

    const fitAndResize = () => {
      try {
        fitAddon.fit()
        void window.actum?.resizeTerminal(terminalId, term.cols, term.rows)
      } catch {
        // Ignore fit when container is hidden/zero-size
      }
    }
    fitAndResize()
    term.focus()

    const onDataDisposable = term.onData((data) => {
      void window.actum?.writeTerminal(terminalId, data)
    })

    // Batch incoming PTY output into one write per animation frame, outside React state
    let pending = ''
    let rafId: number | null = null
    let disposed = false

    const flush = () => {
      rafId = null
      if (disposed || pending.length === 0) return
      const chunk = pending
      pending = ''
      term.write(chunk)
    }

    const enqueue = (chunk: string) => {
      if (disposed || chunk.length === 0) return
      pending += chunk
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush)
      }
    }

    const unsubscribeData = window.actum?.onTerminalData((id, data) => {
      if (id === terminalId) {
        enqueue(data)
      }
    })

    void window.actum?.getTerminalBuffer(terminalId).then((existing) => {
      if (!disposed && existing.length > 0) {
        term.write(existing)
      }
    })

    const observer = new ResizeObserver(() => {
      fitAndResize()
    })
    observer.observe(container)

    return () => {
      disposed = true
      observer.disconnect()
      unsubscribeData?.()
      onDataDisposable.dispose()
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      term.dispose()
      termRef.current = null
    }
  }, [terminalId])

  if (!terminalId) {
    return (
      <div className="empty-state">
        <p className="empty-state-text">This session was started outside Actum Desktop.</p>
        {folder ? (
          <Button
            kind="plain"
            icon="square-terminal"
            onClick={async () => {
              setOpenError(null)
              const res = await window.actum?.openExternalTerminal(folder)
              if (res && !res.ok) setOpenError(res.message)
            }}
          >
            Open terminal in folder
          </Button>
        ) : null}
        {openError ? (
          <p className="approval-error" role="alert">
            {openError}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div
      ref={hostRef}
      className="terminal-host"
      data-terminal-host="true"
      aria-label="Session terminal"
    />
  )
}
