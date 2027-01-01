import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { connectStoreToBridge, useStore, type TabId } from './state/store'
import { buildRows, folderBasename, openRow, type Row } from './state/rows'
import { waitingItems, type Waiting } from './state/waiting'
import { startRequest } from './state/delivery'
import { registerKeys } from './keys'
import { TitleBar } from './features/list/TitleBar'
import { SessionList } from './features/list/SessionList'
import { CloseSession, closeKind, closeLabel, closeTarget } from './features/list/CloseSession'
import { ApprovalCard } from './features/approval/ApprovalCard'
import { Messages } from './features/messages/Messages'
import { nextStep, NextStep } from './features/messages/NextStep'
import { focusActiveComposer } from './features/messages/Composer'
import { Jump, type JumpEntry } from './features/jump/Jump'
import { NewSession, ShareTerminalBar } from './features/terminal/NewSession'
import { StoppedBar } from './features/terminal/StoppedBar'
import { TerminalTab } from './features/terminal/TerminalTab'
import { DiffTab } from './features/diff/DiffTab'
import { Settings, useResolvedTheme } from './features/settings/Settings'
import { Agents } from './features/settings/Agents'
import { Away, useAway } from './features/away/Away'
import type { AwayItem } from './state/away'
import { NotBroughtBack, Restore } from './features/restore/Restore'
import { FlagButton, FlagNotes, useFlagEnds } from './features/orchestrator/Flag'
import { pausedByPlan, PlanButton, PlanNote } from './features/orchestrator/StopPlan'
import { Allowed, AllowedButton } from './features/allowed/Allowed'
import { HoldButton, HoldNote, useHold } from './features/hold/Hold'
import { Practice } from './features/practice/Practice'
import { Tabs } from './ui/Tabs'
import { Button } from './ui/Button'
import type {
  ActionResult,
  AgentLink,
  AgentOption,
  CloseTarget,
  DesktopSettings,
  RestorableSession,
  SetupResult,
  StartTerminalRequest
} from '../shared/types'

const INITIAL_SETTINGS: DesktopSettings = {
  theme: 'system',
  notifications: true,
  terminalAlwaysDark: false,
  closeTo: 'tray',
  zoom: 1,
  sidebarWidth: 260,
  sidebarCollapsed: false,
  pins: [],
  readPositions: {}
}

const NO_SETUP: SetupResult = { ok: false, message: 'Bridge unavailable.', fix: '', output: '' }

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
  const activeTalkBySession = useStore((s) => s.activeTalkBySession)
  const orchestrator = useStore((s) => s.orchestrator)
  const stoppedPlan = useStore((s) => s.stoppedPlan)

  const setOpenSession = useStore((s) => s.setOpenSession)
  const setTab = useStore((s) => s.setTab)
  const setSidebarWidth = useStore((s) => s.setSidebarWidth)
  const setSidebarCollapsed = useStore((s) => s.setSidebarCollapsed)
  const setPins = useStore((s) => s.setPins)
  const setReadPosition = useStore((s) => s.setReadPosition)
  const setReadPositions = useStore((s) => s.setReadPositions)
  const setActiveTalk = useStore((s) => s.setActiveTalk)

  const [selectedWaitingId, setSelectedWaitingId] = useState<string | null>(null)
  const [jumpOpen, setJumpOpen] = useState(false)
  const [allowedOpen, setAllowedOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState<DesktopSettings>(INITIAL_SETTINGS)
  const [newSessionOpen, setNewSessionOpen] = useState(false)
  const [preset, setPreset] = useState<{ name: string; agentId: string } | null>(null)
  const [restorable, setRestorable] = useState<RestorableSession[]>([])
  const [notBack, setNotBack] = useState<
    Array<{ session: RestorableSession; problem: string | null }>
  >([])
  const [closing, setClosing] = useState<Row | null>(null)
  const [found, setFound] = useState<{ talkId: string; messageId: string } | null>(null)
  const [practicing, setPracticing] = useState(false)
  const [agentLinks, setAgentLinks] = useState<Promise<AgentLink[]> | null>(null)
  const [diffJump, setDiffJump] = useState<{ dir: 'next' | 'prev'; seq: number } | undefined>(
    undefined
  )
  const [availableAgents, setAvailableAgents] = useState<AgentOption[]>([
    { id: 'terminal', name: 'Plain terminal', command: '' }
  ])
  const [windowFocused, setWindowFocused] = useState(
    () => typeof document === 'undefined' || document.hasFocus()
  )
  const [restarting, setRestarting] = useState(false)
  const [restartError, setRestartError] = useState<{ message: string; fix: string } | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const approvalHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const announcedIdsRef = useRef<Set<string>>(new Set())
  const initializedWaitingRef = useRef(false)
  const focusHeadingPendingRef = useRef(false)

  const resolvedTheme = useResolvedTheme(settings.theme)

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
  }, [resolvedTheme])

  useEffect(() => {
    const disconnect = connectStoreToBridge()
    void window.ostio?.getSettings().then((loaded) => {
      setSettings(loaded)
      setSidebarWidth(loaded.sidebarWidth)
      setSidebarCollapsed(loaded.sidebarCollapsed)
      setPins(loaded.pins)
      setReadPositions(loaded.readPositions)
    })
    void window.ostio?.lastSessions().then(setRestorable)
    return disconnect
  }, [setPins, setReadPositions, setSidebarCollapsed, setSidebarWidth])

  // At high zoom, auto-collapse list before the main area would be cut off (Design 2.6)
  useEffect(() => {
    const checkViewport = () => {
      if (window.innerWidth < 760 && !useStore.getState().sidebarCollapsed) {
        setSidebarCollapsed(true)
      }
    }
    window.addEventListener('resize', checkViewport)
    return () => window.removeEventListener('resize', checkViewport)
  }, [setSidebarCollapsed])

  useEffect(() => {
    const onFocus = () => setWindowFocused(true)
    const onBlur = () => setWindowFocused(false)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const rows = useMemo(
    () => buildRows(state, terminals, pins, readPositions),
    [state, terminals, pins, readPositions]
  )

  useFlagEnds(rows, state !== null)

  const waiting = useMemo(() => waitingItems(state, can), [state, can])
  const waitingIds = useMemo(() => new Set(waiting.map((w) => w.id)), [waiting])
  const [away, hideAway] = useAway(windowFocused, state, terminals)

  // Practice is for an empty app: a real session or request takes its place.
  const practice =
    practicing && connection === 'running' && rows.length === 0 && waiting.length === 0
  useEffect(() => {
    if (practicing && !practice) setPracticing(false)
  }, [practice, practicing])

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

  // A hub before 0.7.0 does not say anything about a hold, and cannot do it
  const onHold = connection === 'running' ? state?.hold : undefined
  const hold = useHold()
  const setHold = hold.set
  const wasOnHoldRef = useRef(onHold)
  useEffect(() => {
    if (onHold === undefined || onHold === wasOnHoldRef.current) return
    if (wasOnHoldRef.current !== undefined) {
      setAnnouncement(onHold ? 'All messages are on hold.' : 'Messages are released.')
    }
    wasOnHoldRef.current = onHold
  }, [onHold])

  const canTakeBack =
    connection === 'running' && (state?.talks.some((t) => t.allowed !== undefined) ?? false)

  const openTerminalRef = useRef<string | undefined>(undefined)
  const currentRow = useMemo(
    () => openRow(rows, openSession, openTerminalRef.current),
    [rows, openSession]
  )

  useEffect(() => {
    if (!currentRow) return
    openTerminalRef.current = currentRow.terminalId
    if (currentRow.id !== openSession) setOpenSession(currentRow.id)
  }, [currentRow, openSession, setOpenSession])

  const sessionTalks = useMemo(() => {
    if (!state || !currentRow) return []
    return state.talks.filter((t) => t.a === currentRow.name || t.b === currentRow.name)
  }, [currentRow, state])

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
    void window.ostio?.saveSettings({ sidebarCollapsed: next })
  }, [setSidebarCollapsed])

  const handleResize = useCallback(
    (nextWidth: number) => {
      setSidebarWidth(nextWidth)
      void window.ostio?.saveSettings({ sidebarWidth: nextWidth })
    },
    [setSidebarWidth]
  )

  const handleSelectSession = useCallback(
    (id: string) => {
      setSelectedWaitingId(null)
      setFound(null)
      setRestorable([])
      setOpenSession(id)
    },
    [setOpenSession]
  )

  const focusHeadingSoon = useCallback(() => {
    focusHeadingPendingRef.current = true
    queueMicrotask(() => {
      if (focusHeadingPendingRef.current && approvalHeadingRef.current) {
        focusHeadingPendingRef.current = false
        approvalHeadingRef.current.focus()
      }
    })
  }, [])

  const handleSelectWaiting = useCallback(
    (item: Waiting, focusHeading = false) => {
      setSelectedWaitingId(item.id)
      if (item.kind === 'message') {
        const match = rows.find((r) => r.name === item.talk.b || r.name === item.talk.a)
        if (match) {
          setOpenSession(match.id)
          setActiveTalk(match.id, item.talk.id)
        }
      } else if (item.kind === 'files') {
        const match = rows.find((r) => r.name === item.send.from || r.name === item.send.to)
        if (match) setOpenSession(match.id)
      }
      if (focusHeading) {
        focusHeadingSoon()
      }
    },
    [focusHeadingSoon, rows, setActiveTalk, setOpenSession]
  )

  /** The card stands above every session, so the user stays where they are. */
  const handleOpenWaitingTalk = useCallback((talkId: string) => {
    setSelectedWaitingId(`message:${talkId}`)
    focusHeadingSoon()
  }, [focusHeadingSoon])

  const handleSelectWaitingFocus = useCallback(
    (item: Waiting) => handleSelectWaiting(item, true),
    [handleSelectWaiting]
  )

  useEffect(() => {
    return window.ostio?.onOpenWaiting((waitingId) => {
      const found = waiting.find((w) => w.id === waitingId)
      if (found) handleSelectWaiting(found, true)
    })
  }, [handleSelectWaiting, waiting])

  const handleJumpWaiting = useCallback(() => {
    if (waiting.length === 0) return
    const idx = waiting.findIndex((w) => w.id === activeWaiting?.id)
    const next = waiting[(idx + 1) % waiting.length]
    handleSelectWaiting(next, true)
  }, [activeWaiting?.id, handleSelectWaiting, waiting])

  const handleOpenMessage = useCallback(
    (talkId: string, messageId: string) => {
      const talk = state?.talks.find((t) => t.id === talkId)
      if (!talk) return
      const inTalk = (r: Row) => r.name === talk.a || r.name === talk.b
      const row = currentRow && inTalk(currentRow) ? currentRow : rows.find(inTalk)
      if (!row) return
      setOpenSession(row.id)
      setActiveTalk(row.id, talkId)
      setFound({ talkId, messageId })
    },
    [currentRow, rows, setActiveTalk, setOpenSession, state]
  )

  const handleMarkRead = useCallback(
    (talkId: string, messageId: string) => {
      if (useStore.getState().readPositions[talkId] === messageId) return
      setReadPosition(talkId, messageId)
      void window.ostio?.saveSettings({ readPositions: { [talkId]: messageId } })
    },
    [setReadPosition]
  )

  const handleLookForAgents = useCallback(async () => {
    const bridge = window.ostio
    if (!bridge) return []
    // Looking comes first: it may find the folder in which `ostio setup` finds the agent.
    const found = bridge.availableAgents()
    setAgentLinks(found.then(() => bridge.agentLinks()).then((links) => links ?? []))
    const list = await found
    if (list.length > 0) setAvailableAgents(list)
    return list
  }, [])

  const handleNewSession = useCallback(() => {
    setPreset(null)
    void handleLookForAgents().catch(() => {}) // the list from before stays
    setNewSessionOpen(true)
  }, [handleLookForAgents])

  const handleBringBack = useCallback(
    async (chosen: RestorableSession[]) => {
      const failed: typeof notBack = []
      let first: string | null = null
      for (const session of chosen) {
        if (!session.exists) {
          failed.push({ session, problem: null })
          continue
        }
        const { name, agentId, folder } = session
        const res = await window.ostio?.startTerminal({ name, agentId, folder })
        if (res?.ok) {
          useStore.getState().addTerminal(res.terminal)
          first ??= `term:${res.terminal.id}`
        } else {
          failed.push({ session, problem: res?.message ?? 'Bridge unavailable.' })
        }
      }
      setRestorable([])
      setNotBack(failed)
      if (first) {
        setOpenSession(first)
        setTab('terminal')
      }
    },
    [setOpenSession, setTab]
  )
  const handleStartFresh = useCallback(() => {
    setRestorable([])
    void window.ostio?.saveSettings({ lastSessions: [] })
  }, [])

  const loadAgentLinks = useCallback(async () => (await window.ostio?.agentLinks()) ?? null, [])
  const handleConnectAgent = useCallback(
    async (id: string) => (await window.ostio?.connectAgent(id)) ?? NO_SETUP,
    []
  )
  const handleDisconnectAgent = useCallback(
    async (id: string) => (await window.ostio?.disconnectAgent(id)) ?? NO_SETUP,
    []
  )

  const handleCreateSession = useCallback(
    async (req: StartTerminalRequest) => {
      const res = await window.ostio?.startTerminal(req)
      if (!res) {
        return { ok: false as const, message: 'Bridge unavailable.', fix: '' }
      }
      if (!res.ok) return res
      // The list of terminals may arrive after this answer.
      useStore.getState().addTerminal(res.terminal)
      setRestorable([])
      setOpenSession(`term:${res.terminal.id}`)
      setTab('terminal')
      return { ok: true as const }
    },
    [setOpenSession, setTab]
  )

  const handleOpenTerminal = useCallback(
    (row: Row) => {
      handleSelectSession(row.id)
      setTab('terminal')
    },
    [handleSelectSession, setTab]
  )

  const handleOpenAway = useCallback(
    ({ open }: AwayItem) => {
      if (open.kind === 'message') {
        handleOpenMessage(open.talkId, open.messageId)
        setTab('messages')
      } else if (open.kind === 'waiting') {
        const item = waiting.find((w) => w.id === open.id)
        if (item) handleSelectWaiting(item, true)
      } else {
        // Sharing may have given it another id since
        const row = rows.find(
          (r) => r.id === open.id || (open.terminalId && r.terminalId === open.terminalId)
        )
        if (row) handleOpenTerminal(row)
      }
    },
    [handleOpenMessage, handleOpenTerminal, handleSelectWaiting, rows, setTab, waiting]
  )

  /** The conversations stay with the old session in the hub, until the new one is shared under its name. */
  const handleStartAgain = useCallback(
    async (row: Row): Promise<string | null> => {
      const req = startRequest(row)
      if (!req) return 'Ostio does not know how to start this agent.'
      const res = await handleCreateSession(req)
      if (!res.ok) return `${res.message} ${res.fix}`.trim()
      if (row.terminalId && row.ended) await window.ostio?.closeSession({ terminalId: row.terminalId })
      return null
    },
    [handleCreateSession]
  )

  useEffect(() => {
    return registerKeys({
      nextWaiting: handleJumpWaiting,
      openJump: () => setJumpOpen(true),
      toggleSidebar: handleToggleSidebar,
      selectSessionIndex: (idx) => {
        const localRows = rows.filter((r) => r.place === 'local')
        const target = localRows[idx] ?? rows[idx]
        if (target) handleSelectSession(target.id)
      },
      selectTab: setTab,
      prevSession: () => {
        if (rows.length === 0) return
        const idx = rows.findIndex((r) => r.id === openSession)
        const nextIdx = idx <= 0 ? rows.length - 1 : idx - 1
        handleSelectSession(rows[nextIdx].id)
      },
      nextSession: () => {
        if (rows.length === 0) return
        const idx = rows.findIndex((r) => r.id === openSession)
        const nextIdx = (idx + 1) % rows.length
        handleSelectSession(rows[nextIdx].id)
      },
      focusComposer: () => {
        setTab('messages')
        queueMicrotask(() => focusActiveComposer())
      },
      newSession: handleNewSession,
      nextDiff: () => {
        if (tab === 'diff') {
          setDiffJump((prev) => ({ dir: 'next', seq: (prev?.seq ?? 0) + 1 }))
        }
      },
      prevDiff: () => {
        if (tab === 'diff') {
          setDiffJump((prev) => ({ dir: 'prev', seq: (prev?.seq ?? 0) + 1 }))
        }
      }
    })
  }, [
    handleJumpWaiting,
    handleNewSession,
    handleSelectSession,
    handleToggleSidebar,
    openSession,
    rows,
    setTab,
    tab
  ])

  const handleSaveSettings = useCallback(
    (patch: Partial<DesktopSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }))
      if (patch.pins) setPins(patch.pins)
      void window.ostio?.saveSettings(patch).then((saved) => {
        setSettings(saved)
      })
    },
    [setPins]
  )

  const handleTogglePin = useCallback(
    (sessionId: string) => {
      const current = useStore.getState().pins
      const next = current.includes(sessionId)
        ? current.filter((p) => p !== sessionId)
        : [sessionId, ...current]
      handleSaveSettings({ pins: next })
    },
    [handleSaveSettings]
  )

  // Sharing gives a session another id while the question is open.
  const closingRow = closing
    ? (rows.find(
        (r) => r.id === closing.id || (r.terminalId && r.terminalId === closing.terminalId)
      ) ?? null)
    : null

  // A session that is gone answers the question, also when it is shared again later.
  const closingGone = closing !== null && closingRow === null
  useEffect(() => {
    if (closingGone) setClosing(null)
  }, [closingGone])

  const confirmClose = useCallback(
    async (target: CloseTarget) =>
      (await window.ostio?.closeSession(target)) ?? {
        ok: false as const,
        message: 'Bridge unavailable.',
        fix: ''
      },
    []
  )

  const handleCloseSession = useCallback(
    (row: Row) => {
      if (closeKind(row, useStore.getState().terminals) === 'remove') {
        void confirmClose(closeTarget(row))
      } else {
        setClosing(row)
      }
    },
    [confirmClose]
  )
  const currentClose = currentRow ? closeKind(currentRow, terminals) : null

  const handleRowContextMenu = useCallback(
    (row: Row) => {
      const pinned = useStore.getState().pins.includes(row.id)
      const kind = closeKind(row, useStore.getState().terminals)
      void window.ostio
        ?.showSessionMenu({
          id: row.id,
          pinned,
          folder: row.folder,
          ...(kind ? { close: closeLabel(kind) } : {})
        })
        .then((choice) => {
          if (!choice) return
          if (choice === 'toggle-pin') {
            handleTogglePin(row.id)
          } else if (choice === 'tab-messages') {
            handleSelectSession(row.id)
            setTab('messages')
          } else if (choice === 'tab-terminal') {
            handleSelectSession(row.id)
            setTab('terminal')
          } else if (choice === 'tab-diff') {
            handleSelectSession(row.id)
            setTab('diff')
          } else if (choice === 'open-folder-terminal' && row.folder) {
            void window.ostio?.openExternalTerminal(row.folder)
          } else if (choice === 'close') {
            handleCloseSession(row)
          }
        })
    },
    [handleCloseSession, handleSelectSession, handleTogglePin, setTab]
  )

  const jumpEntries = useMemo<JumpEntry[]>(() => {
    const entries: JumpEntry[] = rows.map((row) => ({
      id: `session:${row.id}`,
      kind: 'session',
      label: row.name,
      detail: row.agent,
      onSelect: () => handleSelectSession(row.id)
    }))
    if (waiting.length > 0) {
      entries.push({
        id: 'cmd:next-waiting',
        kind: 'command',
        label: 'Next item that needs you',
        detail: 'Ctrl+Shift+U',
        onSelect: handleJumpWaiting
      })
    }
    if (canTakeBack) {
      entries.push({
        id: 'cmd:allowed',
        kind: 'command',
        label: 'Allowed conversations',
        onSelect: () => setAllowedOpen(true)
      })
    }
    if (onHold !== undefined) {
      entries.push({
        id: 'cmd:hold',
        kind: 'command',
        label: onHold ? 'Release all messages' : 'Hold all messages',
        onSelect: () => void setHold(!onHold)
      })
    }
    entries.push(
      {
        id: 'cmd:toggle-list',
        kind: 'command',
        label: sidebarCollapsed ? 'Show session list' : 'Hide session list',
        detail: 'Ctrl+Shift+B',
        onSelect: handleToggleSidebar
      },
      {
        id: 'cmd:tab-messages',
        kind: 'command',
        label: 'Open Messages tab',
        detail: 'Alt+1',
        onSelect: () => setTab('messages')
      },
      {
        id: 'cmd:tab-terminal',
        kind: 'command',
        label: 'Open Terminal tab',
        detail: 'Alt+2',
        onSelect: () => setTab('terminal')
      },
      {
        id: 'cmd:tab-diff',
        kind: 'command',
        label: 'Open Diff tab',
        detail: 'Alt+3',
        onSelect: () => setTab('diff')
      },
      {
        id: 'cmd:new-session',
        kind: 'command',
        label: 'New session',
        detail: 'Ctrl+N',
        onSelect: handleNewSession
      },
      {
        id: 'cmd:settings',
        kind: 'command',
        label: 'Settings',
        onSelect: () => setSettingsOpen(true)
      }
    )
    if (currentRow) {
      const isPinned = pins.includes(currentRow.id)
      entries.push({
        id: 'cmd:toggle-pin',
        kind: 'command',
        label: isPinned ? `Unpin ${currentRow.name}` : `Pin ${currentRow.name} to top`,
        onSelect: () => handleTogglePin(currentRow.id)
      })
      if (currentClose) {
        entries.push({
          id: 'cmd:close-session',
          kind: 'command',
          label: `${closeLabel(currentClose)}: ${currentRow.name}`,
          onSelect: () => handleCloseSession(currentRow)
        })
      }
    }
    return entries
  }, [
    canTakeBack,
    currentClose,
    currentRow,
    handleCloseSession,
    handleJumpWaiting,
    handleNewSession,
    handleSelectSession,
    handleTogglePin,
    handleToggleSidebar,
    onHold,
    pins,
    rows,
    setHold,
    setTab,
    sidebarCollapsed,
    waiting.length
  ])

  const sharedWith = useMemo(() => {
    if (!currentRow?.folder) return []
    const target = currentRow.folder.toLowerCase()
    return rows
      .filter((r) => r.place === 'local' && r.folder.toLowerCase() === target)
      .map((r) => r.name)
  }, [currentRow?.folder, rows])

  const loadGitChanges = useCallback(
    (folder: string) =>
      window.ostio?.gitChanges(folder) ?? Promise.resolve({ kind: 'missing' as const }),
    []
  )

  const busyFolders = useMemo(
    () =>
      rows
        .filter((r) => r.place === 'local' && r.folder && !r.ended && r.state !== 'away')
        .map((r) => ({ folder: r.folder, name: r.name })),
    [rows]
  )
  const isGitFolder = useCallback(
    async (folder: string) => (await loadGitChanges(folder)).kind === 'ok',
    [loadGitChanges]
  )

  const loadGitFileDiff = useCallback(
    (folder: string, path: string) =>
      window.ostio?.gitFileDiff(folder, path) ?? Promise.resolve(''),
    []
  )

  /** As a person types it: an agent takes an Enter that comes with the text for a line break of a paste. */
  const typeAndEnter = useCallback(async (terminalId: string, text: string): Promise<ActionResult> => {
    const bridge = window.ostio
    if (!bridge) return { ok: false, message: 'Bridge unavailable.', fix: '' }
    const typed = await bridge.writeTerminal(terminalId, text)
    if (!typed.ok) return typed
    await new Promise((done) => setTimeout(done, 400))
    return bridge.writeTerminal(terminalId, '\r')
  }, [])

  const handlePutInTerminal = useCallback(
    async (terminalId: string, text: string) => {
      const res = await window.ostio?.writeTerminal(terminalId, text)
      if (res && !res.ok) return `${res.message} ${res.fix}`.trim()
      setTab('terminal')
      return null
    },
    [setTab]
  )

  const handleRestart = useCallback(async () => {
    setRestarting(true)
    setRestartError(null)
    try {
      const res = await window.ostio?.restartEngine()
      if (res && !res.ok) {
        setRestartError({ message: res.message, fix: res.fix })
      }
    } finally {
      setRestarting(false)
    }
  }, [])

  const typeLine = async (terminalId: string, text: string) => {
    const res = await typeAndEnter(terminalId, text)
    return res.ok ? null : `${res.message} ${res.fix}`.trim()
  }

  // Terminals that run already need no bringing back, for example after the window was loaded again
  const restoring = restorable.length > 0 && terminals.length === 0

  const renderMainContent = () => {
    if (connection === 'starting') {
      return (
        <div className="empty-state" role="status">
          <h1 className="empty-state-title">Starting Ostio...</h1>
          <p className="empty-state-text">
            Looking for the local Ostio hub on this computer.
          </p>
        </div>
      )
    }

    if (connection === 'stopped') {
      const detail = restartError ?? connectionError
      return (
        <div className="empty-state" role="alert">
          <h1 className="empty-state-title">The Ostio hub is not running.</h1>
          {detail?.fix ? <p className="empty-state-text">{detail.fix}</p> : null}
          <Button kind="main" disabled={restarting} onClick={() => void handleRestart()}>
            {restarting ? 'Starting Ostio...' : 'Start again'}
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

    const talks = state?.talks ?? []
    const stoppedLead =
      pausedByPlan(stoppedPlan, talks).length > 0
        ? rows.find((r) => r.id === stoppedPlan?.id)?.name
        : undefined
    const card = activeWaiting ? (
      <ApprovalCard
        item={activeWaiting}
        sessions={state?.sessions ?? []}
        storage={state?.storage ?? []}
        headingRef={approvalHeadingRef}
        planStopped={stoppedLead !== undefined && waitingMatchesSession(activeWaiting, stoppedLead)}
        onHold={onHold}
      />
    ) : null

    const holdNote =
      onHold !== undefined ? <HoldNote on={onHold} talks={talks} problem={hold.problem} /> : null

    if (restoring) {
      return (
        <>
          {holdNote}
          {card}
          <Restore sessions={restorable} onBring={handleBringBack} onFresh={handleStartFresh} />
        </>
      )
    }

    const notes = notBack.map((entry) => {
      const hide = () => setNotBack((prev) => prev.filter((x) => x !== entry))
      const { name, agentId } = entry.session
      return (
        <NotBroughtBack
          key={`${name}\0${entry.session.folder}`}
          session={entry.session}
          problem={entry.problem}
          onHide={hide}
          onChoose={() => {
            hide()
            handleNewSession()
            setPreset({ name, agentId })
          }}
        />
      )
    })

    if (rows.length === 0 || !currentRow) {
      return (
        <>
          {holdNote}
          {notes}
          {card}
          <div className="empty-state">
            <h1 className="empty-state-title">No sessions yet</h1>
            <p className="empty-state-text">
              A session is a coding agent running in a folder that can exchange messages with other
              agents through Ostio.
            </p>
            <Button kind="main" icon="plus" onClick={handleNewSession}>
              New session
            </Button>
            <div className="practice-start">
              <Button kind="plain" onClick={() => setPracticing(true)}>
                Try a practice message
              </Button>
              <span>Two practice agents, nothing at risk.</span>
            </div>
            <p className="empty-state-text">
              To share an agent you already started elsewhere, ask it:{' '}
              <span className="empty-state-code">Share this session in Ostio</span>
            </p>
          </div>
        </>
      )
    }

    // In a plain shell the remarks would run as a command.
    const canType = terminals.some(
      (t) => t.id === currentRow.terminalId && t.state === 'running' && t.agent !== 'Plain terminal'
    )
    const stopped = terminals.find((t) => t.id === currentRow.terminalId && t.state === 'exited')
    const step = nextStep(currentRow, rows, state?.talks.length ?? 0)
    const showStep = (bar: boolean) =>
      step ? (
        <NextStep
          key={currentRow.id}
          row={currentRow}
          step={step}
          bar={bar}
          onOpen={handleSelectSession}
          onNew={handleNewSession}
          onPut={(text) => handlePutInTerminal(currentRow.terminalId!, text)}
        />
      ) : null

    return (
      <>
        <div className="session-bar">
          <Tabs<TabId>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'messages', label: 'Messages', icon: 'message-square' },
              { id: 'terminal', label: 'Terminal', icon: 'square-terminal' },
              { id: 'diff', label: 'Diff', icon: 'file-diff' }
            ]}
          />
          {canType && !currentRow.id.startsWith('term:') ? (
            <FlagButton
              key={currentRow.id}
              row={currentRow}
              onType={typeLine}
              onShow={() => setTab('terminal')}
            />
          ) : null}
          <PlanButton key={`plan:${currentRow.id}`} row={currentRow} talks={talks} />
          {currentClose ? (
            <Button kind="plain" icon="x" onClick={() => handleCloseSession(currentRow)}>
              {closeLabel(currentClose)}
            </Button>
          ) : null}
        </div>
        {holdNote}
        {away ? (
          <Away {...away} waiting={waitingIds} onOpen={handleOpenAway} onHide={hideAway} />
        ) : null}
        {notes}
        <FlagNotes
          row={currentRow}
          rows={rows}
          inTerminal={tab === 'terminal'}
          onOpen={handleOpenTerminal}
        />
        <PlanNote row={currentRow} talks={talks} onTell={() => handleOpenTerminal(currentRow)} />
        {card}
        {currentRow.terminalId && currentRow.id.startsWith('term:') ? (
          <ShareTerminalBar
            key={currentRow.terminalId}
            name={currentRow.name}
            onShare={async (cmd) => {
              await window.ostio?.writeTerminal(currentRow.terminalId!, cmd)
            }}
          />
        ) : null}
        {tab === 'terminal' && currentRow.terminalId && orchestrator !== currentRow.id ? showStep(true) : null}
        {tab === 'messages' ? (
          <Messages
            sessionId={currentRow.id}
            sessionName={currentRow.name}
            terminalId={currentRow.terminalId}
            talks={sessionTalks}
            allTalks={state?.talks ?? []}
            activeTalkId={activeTalkBySession[currentRow.id]}
            found={found}
            onOpenMessage={handleOpenMessage}
            onOpenWaiting={handleOpenWaitingTalk}
            rows={rows}
            onOpenTerminal={handleOpenTerminal}
            onStartAgain={handleStartAgain}
            onSelectTalk={(talkId) => {
              setFound(null)
              setActiveTalk(currentRow.id, talkId)
            }}
            canDelivery={can.delivery}
            windowFocused={windowFocused}
            empty={showStep(false)}
            onMarkRead={handleMarkRead}
            onSendTerminal={typeAndEnter}
          />
        ) : tab === 'terminal' ? (
          <>
            {stopped?.exitCode ? (
              <StoppedBar
                key={stopped.id}
                agent={stopped.agent}
                exitCode={stopped.exitCode}
                onStartAgain={
                  startRequest(currentRow) ? () => handleStartAgain(currentRow) : undefined
                }
              />
            ) : null}
            <TerminalTab
              terminalId={currentRow.terminalId}
              folder={currentRow.folder}
              theme={resolvedTheme}
              terminalAlwaysDark={settings.terminalAlwaysDark}
            />
          </>
        ) : (
          <DiffTab
            folder={currentRow.folder}
            sharedWith={sharedWith}
            windowFocused={windowFocused}
            jumpSignal={diffJump}
            loadChanges={loadGitChanges}
            loadDiff={loadGitFileDiff}
            remarks={{
              sessionKey: currentRow.terminalId ?? currentRow.id,
              name: currentRow.name,
              // Only a shared session has a known status
              busy: currentRow.state === 'working' && !currentRow.id.startsWith('term:'),
              ...(canType
                ? {
                    onSend: (text: string) => typeLine(currentRow.terminalId!, text),
                    onShow: () => setTab('terminal')
                  }
                : {})
            }}
          />
        )}
      </>
    )
  }

  return (
    <div className="app-shell">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      {practice ? (
        <Practice
          sidebarWidth={sidebarWidth}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          onOpenSettings={() => setSettingsOpen(true)}
          onResize={handleResize}
          onNewSession={handleNewSession}
          onEnd={() => setPracticing(false)}
        />
      ) : (
        <>
          <TitleBar
            waitingCount={waiting.length}
            sessionName={restoring ? undefined : currentRow?.name}
            sessionDetail={currentRow && !restoring ? folderBasename(currentRow.folder) : undefined}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={handleToggleSidebar}
            onJumpWaiting={handleJumpWaiting}
            onOpenSettings={() => setSettingsOpen(true)}
          >
            {canTakeBack ? <AllowedButton onOpen={() => setAllowedOpen(true)} /> : null}
            {onHold !== undefined ? <HoldButton on={onHold} onSet={(on) => void setHold(on)} /> : null}
          </TitleBar>
          <div className="app-body">
            <SessionList
              rows={rows}
              waiting={waiting}
              openSession={restoring ? null : openSession}
              activeWaitingId={activeWaiting?.id}
              orchestrator={orchestrator}
              width={sidebarWidth}
              collapsed={sidebarCollapsed}
              onSelectSession={handleSelectSession}
              onSelectWaiting={handleSelectWaitingFocus}
              onResize={handleResize}
              onNewSession={handleNewSession}
              onRowContextMenu={handleRowContextMenu}
              onCloseSession={handleCloseSession}
            />
            <main className="main-area">{renderMainContent()}</main>
          </div>
        </>
      )}
      <Jump open={jumpOpen} entries={jumpEntries} onClose={() => setJumpOpen(false)} />
      <Allowed
        open={allowedOpen}
        talks={state?.talks ?? []}
        sessions={state?.sessions ?? []}
        onClose={() => setAllowedOpen(false)}
      />
      <Settings
        open={settingsOpen}
        settings={settings}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      >
        <Agents
          load={loadAgentLinks}
          onConnect={handleConnectAgent}
          onDisconnect={handleDisconnectAgent}
        />
      </Settings>
      <CloseSession
        row={closingRow}
        terminals={terminals}
        onConfirm={confirmClose}
        onDone={() => setClosing(null)}
      />
      <NewSession
        open={newSessionOpen}
        agents={availableAgents}
        preset={preset}
        busyFolders={busyFolders}
        isGitFolder={isGitFolder}
        links={agentLinks}
        onConnect={handleConnectAgent}
        onCreate={handleCreateSession}
        onLookAgain={handleLookForAgents}
        onPickFolder={() => window.ostio?.pickFolder() ?? Promise.resolve(null)}
        onClose={() => setNewSessionOpen(false)}
      />
    </div>
  )
}
