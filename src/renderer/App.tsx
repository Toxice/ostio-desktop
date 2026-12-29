import { useCallback, useEffect, useMemo, useState } from 'react'
import { connectStoreToBridge, useStore, type TabId } from './state/store'
import { buildRows, folderBasename } from './state/rows'
import { waitingItems, type Waiting } from './state/waiting'
import { TitleBar } from './features/list/TitleBar'
import { SessionList } from './features/list/SessionList'
import { Tabs } from './ui/Tabs'
import { Button } from './ui/Button'

export function App() {
  const state = useStore((s) => s.state)
  const can = useStore((s) => s.can)
  const connection = useStore((s) => s.connection)
  const connectionError = useStore((s) => s.connectionError)
  const openSession = useStore((s) => s.openSession)
  const tab = useStore((s) => s.tab)
  const terminals = useStore((s) => s.terminals)
  const pins = useStore((s) => s.pins)
  const readPositions = useStore((s) => s.readPositions)
  const sidebarWidth = useStore((s) => s.sidebarWidth)
  const sidebarCollapsed = useStore((s) => s.sidebarCollapsed)

  const setOpenSession = useStore((s) => s.setOpenSession)
  const setTab = useStore((s) => s.setTab)
  const setSidebarWidth = useStore((s) => s.setSidebarWidth)
  const setSidebarCollapsed = useStore((s) => s.setSidebarCollapsed)
  const setPins = useStore((s) => s.setPins)
  const setReadPositions = useStore((s) => s.setReadPositions)

  const [selectedWaitingId, setSelectedWaitingId] = useState<string | null>(null)
  const [restarting, setRestarting] = useState(false)
  const [restartError, setRestartError] = useState<{ message: string; fix: string } | null>(null)

  useEffect(() => {
    const disconnect = connectStoreToBridge()
    void window.actum?.getSettings().then((settings) => {
      setSidebarWidth(settings.sidebarWidth)
      setSidebarCollapsed(settings.sidebarCollapsed)
      setPins(settings.pins)
      setReadPositions(settings.readPositions)
    })
    return disconnect
  }, [setPins, setReadPositions, setSidebarCollapsed, setSidebarWidth])

  const rows = useMemo(
    () => buildRows(state, terminals, pins, readPositions),
    [state, terminals, pins, readPositions]
  )

  const waiting = useMemo(() => waitingItems(state, can), [state, can])

  useEffect(() => {
    if (rows.length === 0) return
    if (!openSession || !rows.some((r) => r.id === openSession)) {
      setOpenSession(rows[0].id)
    }
  }, [openSession, rows, setOpenSession])

  const currentRow = useMemo(
    () => rows.find((r) => r.id === openSession) ?? null,
    [rows, openSession]
  )

  const handleToggleSidebar = useCallback(() => {
    const next = !useStore.getState().sidebarCollapsed
    setSidebarCollapsed(next)
    void window.actum?.saveSettings({ sidebarCollapsed: next })
  }, [setSidebarCollapsed])

  const handleResize = useCallback(
    (nextWidth: number) => {
      setSidebarWidth(nextWidth)
      void window.actum?.saveSettings({ sidebarWidth: nextWidth })
    },
    [setSidebarWidth]
  )

  const handleSelectWaiting = useCallback(
    (item: Waiting) => {
      setSelectedWaitingId(item.id)
      if (item.kind === 'message') {
        const match = rows.find(
          (r) => r.name === item.talk.b || r.name === item.talk.a
        )
        if (match) setOpenSession(match.id)
      } else if (item.kind === 'files') {
        const match = rows.find(
          (r) => r.name === item.send.from || r.name === item.send.to
        )
        if (match) setOpenSession(match.id)
      }
    },
    [rows, setOpenSession]
  )

  const handleJumpWaiting = useCallback(() => {
    if (waiting.length === 0) return
    const idx = waiting.findIndex((w) => w.id === selectedWaitingId)
    const next = waiting[(idx + 1) % waiting.length]
    handleSelectWaiting(next)
  }, [handleSelectWaiting, selectedWaitingId, waiting])

  const handleRestart = useCallback(async () => {
    setRestarting(true)
    setRestartError(null)
    try {
      const res = await window.actum?.restartEngine()
      if (res && !res.ok) {
        setRestartError({ message: res.message, fix: res.fix })
      }
    } finally {
      setRestarting(false)
    }
  }, [])

  const handleNewSession = useCallback(() => {
    // Wired to NewSession dialog in Stage 3 (Task 9)
  }, [])

  const renderMainContent = () => {
    if (connection === 'starting') {
      return (
        <div className="empty-state" role="status">
          <h1 className="empty-state-title">Starting Actum...</h1>
          <p className="empty-state-text">
            Looking for the local Actum engine on this computer.
          </p>
        </div>
      )
    }

    if (connection === 'stopped') {
      const detail = restartError ?? connectionError
      return (
        <div className="empty-state" role="alert">
          <h1 className="empty-state-title">Actum is not running.</h1>
          {detail?.fix ? <p className="empty-state-text">{detail.fix}</p> : null}
          <Button kind="main" disabled={restarting} onClick={() => void handleRestart()}>
            {restarting ? 'Starting Actum...' : 'Start again'}
          </Button>
          {detail ? (
            <details className="empty-state-details">
              <summary>Details</summary>
              <pre>{detail.message}</pre>
            </details>
          ) : null}
        </div>
      )
    }

    if (rows.length === 0) {
      return (
        <div className="empty-state">
          <h1 className="empty-state-title">No sessions yet</h1>
          <p className="empty-state-text">
            A session is a coding agent running in a folder that can exchange messages with other
            agents through Actum.
          </p>
          <Button kind="main" icon="plus" onClick={handleNewSession}>
            New session
          </Button>
          <p className="empty-state-text">
            To share an agent you already started elsewhere, ask it:{' '}
            <span className="empty-state-code">Share this session in Actum</span>
          </p>
        </div>
      )
    }

    return (
      <>
        <Tabs<TabId>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'messages', label: 'Messages', icon: 'message-square' },
            { id: 'terminal', label: 'Terminal', icon: 'square-terminal' },
            { id: 'diff', label: 'Diff', icon: 'file-diff' }
          ]}
        />
        <div className="empty-state">
          <p className="empty-state-text">
            {tab === 'messages'
              ? 'No messages yet. Agents\u2019 messages to each other will appear here.'
              : tab === 'terminal'
                ? 'This session was started outside Actum Desktop.'
                : 'No changes in this folder.'}
          </p>
        </div>
      </>
    )
  }

  return (
    <div className="app-shell">
      <TitleBar
        waitingCount={waiting.length}
        sessionName={currentRow?.name}
        sessionDetail={currentRow ? folderBasename(currentRow.folder) : undefined}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
        onJumpWaiting={handleJumpWaiting}
      />
      <div className="app-body">
        <SessionList
          rows={rows}
          waiting={waiting}
          openSession={openSession}
          activeWaitingId={selectedWaitingId}
          width={sidebarWidth}
          collapsed={sidebarCollapsed}
          onSelectSession={setOpenSession}
          onSelectWaiting={handleSelectWaiting}
          onResize={handleResize}
          onNewSession={handleNewSession}
        />
        <main className="main-area">{renderMainContent()}</main>
      </div>
    </div>
  )
}
