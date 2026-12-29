import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { connectStoreToBridge, useStore, type TabId } from './state/store'
import { buildRows, folderBasename } from './state/rows'
import { waitingItems, type Waiting } from './state/waiting'
import { TitleBar } from './features/list/TitleBar'
import { SessionList } from './features/list/SessionList'
import { ApprovalCard } from './features/approval/ApprovalCard'
import { Tabs } from './ui/Tabs'
import { Button } from './ui/Button'

function waitingMatchesSession(item: Waiting, sessionName: string): boolean {
  if (item.kind === 'message') {
    return item.talk.a === sessionName || item.talk.b === sessionName
  }
  if (item.kind === 'files') {
    return item.send.from === sessionName || item.send.to === sessionName
  }
  return false
}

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
  const [announcement, setAnnouncement] = useState('')

  const approvalHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const announcedIdsRef = useRef<Set<string>>(new Set())
  const initializedWaitingRef = useRef(false)
  const focusHeadingPendingRef = useRef(false)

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

  // Announce newly arriving waiting items politely without moving focus (Design 2.6)
  useEffect(() => {
    if (!state) return
    if (!initializedWaitingRef.current) {
      initializedWaitingRef.current = true
      for (const item of waiting) announcedIdsRef.current.add(item.id)
      return
    }
    const newlyArrived = waiting.filter((item) => !announcedIdsRef.current.has(item.id))
    for (const item of newlyArrived) announcedIdsRef.current.add(item.id)
    if (newlyArrived.length > 0) {
      const first = newlyArrived[0]
      if (first.kind === 'message') {
        setAnnouncement(`${first.messages[0]?.from || first.talk.a} needs your approval.`)
      } else if (first.kind === 'files') {
        setAnnouncement(`${first.send.from} wants to send files.`)
      } else {
        setAnnouncement(`${first.request.name || first.request.said_name} wants to connect.`)
      }
    }
  }, [state, waiting])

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

  const activeWaiting = useMemo<Waiting | null>(() => {
    if (waiting.length === 0) return null
    if (selectedWaitingId) {
      const chosen = waiting.find((w) => w.id === selectedWaitingId)
      if (chosen) return chosen
    }
    if (currentRow) {
      const forSession = waiting.find((w) => waitingMatchesSession(w, currentRow.name))
      if (forSession) return forSession
    }
    return waiting.find((w) => w.kind === 'connect') ?? null
  }, [currentRow, selectedWaitingId, waiting])

  useEffect(() => {
    if (focusHeadingPendingRef.current && activeWaiting && approvalHeadingRef.current) {
      focusHeadingPendingRef.current = false
      approvalHeadingRef.current.focus()
    }
  }, [activeWaiting])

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
    (item: Waiting, focusHeading = false) => {
      setSelectedWaitingId(item.id)
      if (item.kind === 'message') {
        const match = rows.find((r) => r.name === item.talk.b || r.name === item.talk.a)
        if (match) setOpenSession(match.id)
      } else if (item.kind === 'files') {
        const match = rows.find((r) => r.name === item.send.from || r.name === item.send.to)
        if (match) setOpenSession(match.id)
      }
      if (focusHeading) {
        focusHeadingPendingRef.current = true
        queueMicrotask(() => {
          if (focusHeadingPendingRef.current && approvalHeadingRef.current) {
            focusHeadingPendingRef.current = false
            approvalHeadingRef.current.focus()
          }
        })
      }
    },
    [rows, setOpenSession]
  )

  const handleJumpWaiting = useCallback(() => {
    if (waiting.length === 0) return
    const idx = waiting.findIndex((w) => w.id === activeWaiting?.id)
    const next = waiting[(idx + 1) % waiting.length]
    handleSelectWaiting(next, true)
  }, [activeWaiting?.id, handleSelectWaiting, waiting])

  // Ctrl+Shift+U / Cmd+Shift+U jumps to next waiting item and focuses card heading
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.shiftKey && event.key.toLowerCase() === 'u') {
        event.preventDefault()
        handleJumpWaiting()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleJumpWaiting])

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
        <>
          {activeWaiting ? (
            <ApprovalCard
              item={activeWaiting}
              sessions={state?.sessions ?? []}
              storage={state?.storage ?? []}
              headingRef={approvalHeadingRef}
            />
          ) : null}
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
        </>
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
        {activeWaiting ? (
          <ApprovalCard
            item={activeWaiting}
            sessions={state?.sessions ?? []}
            storage={state?.storage ?? []}
            headingRef={approvalHeadingRef}
          />
        ) : null}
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
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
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
          activeWaitingId={activeWaiting?.id}
          width={sidebarWidth}
          collapsed={sidebarCollapsed}
          onSelectSession={(id) => {
            setSelectedWaitingId(null)
            setOpenSession(id)
          }}
          onSelectWaiting={(item) => handleSelectWaiting(item, true)}
          onResize={handleResize}
          onNewSession={handleNewSession}
        />
        <main className="main-area">{renderMainContent()}</main>
      </div>
    </div>
  )
}
