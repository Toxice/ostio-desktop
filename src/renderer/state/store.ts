import { create } from 'zustand'
import type {
  Connection,
  EngineCapabilities,
  EngineState,
  TerminalInfo
} from '../../shared/types'

import { allowedNow } from './delivery'
import type { Remark } from '../features/diff/remarks'

export type TabId = 'messages' | 'terminal' | 'diff'

export interface ConnectionError {
  code: string
  message: string
  fix: string
}

/** What the user should know after moving the orchestrator flag. `id` is the session in which it is said. */
export type FlagNote =
  | { kind: 'busy' | 'removed'; id: string }
  | { kind: 'moved'; id: string; old: string }

/** The user stopped the plan of this session. */
export interface StoppedPlan {
  id: string
  /** Only these go on again with it. */
  talks: string[]
  failed: { names: string[]; problem: string; still: 'not paused' | 'still paused' } | null
}

export interface DesktopStore {
  can: EngineCapabilities
  state: EngineState | null
  connection: Connection
  connectionError: ConnectionError | null
  openSession: string | null
  tab: TabId
  terminals: TerminalInfo[]
  drafts: Record<string, string>
  pins: string[]
  readPositions: Record<string, string>
  sidebarWidth: number
  sidebarCollapsed: boolean
  activeTalkBySession: Record<string, string>
  /** When the user allowed a message, as far as this window saw it. */
  allowedAt: Record<string, number>
  /** The session with the orchestrator flag; one for all projects. */
  orchestrator: string | null
  flagNote: FlagNote | null
  stoppedPlan: StoppedPlan | null
  /** Remarks on changes that are not sent yet, and the one that is being written, by terminal or session. */
  remarks: Record<string, Remark[]>
  remarkDrafts: Record<string, Remark | undefined>

  setState: (state: EngineState) => void
  setTerminals: (terminals: TerminalInfo[]) => void
  addTerminal: (terminal: TerminalInfo) => void
  setConnection: (
    connection: Connection,
    can?: EngineCapabilities,
    error?: ConnectionError | null
  ) => void
  setOpenSession: (id: string | null) => void
  setTab: (tab: TabId) => void
  setDraft: (key: string, text: string) => void
  clearDraft: (key: string) => void
  setPins: (pins: string[]) => void
  setReadPosition: (talkId: string, messageId: string) => void
  setReadPositions: (positions: Record<string, string>) => void
  setSidebarWidth: (width: number) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setActiveTalk: (sessionId: string, talkId: string) => void
  setOrchestrator: (id: string | null, note: FlagNote | null) => void
  setStoppedPlan: (plan: StoppedPlan | null) => void
  setRemarks: (key: string, change: (list: Remark[]) => Remark[]) => void
  setRemarkDraft: (key: string, draft: Remark | undefined) => void
}

export const useStore = create<DesktopStore>((set) => ({
  can: { files: false, delivery: false },
  state: null,
  connection: 'starting',
  connectionError: null,
  openSession: null,
  tab: 'messages',
  terminals: [],
  drafts: {},
  pins: [],
  readPositions: {},
  sidebarWidth: 260,
  sidebarCollapsed: false,
  activeTalkBySession: {},
  allowedAt: {},
  orchestrator: null,
  flagNote: null,
  stoppedPlan: null,
  remarks: {},
  remarkDrafts: {},

  setState: (state) =>
    set((prev) => {
      const allowed = allowedNow(prev.state, state)
      if (allowed.length === 0) return { state }
      const now = Date.now()
      return {
        state,
        allowedAt: { ...prev.allowedAt, ...Object.fromEntries(allowed.map((id) => [id, now])) }
      }
    }),
  setTerminals: (terminals) => set({ terminals }),
  addTerminal: (terminal) =>
    set((prev) =>
      prev.terminals.some((t) => t.id === terminal.id)
        ? prev
        : { terminals: [...prev.terminals, terminal] }
    ),
  setConnection: (connection, can, error = null) =>
    set((prev) => ({
      connection,
      can: can ?? prev.can,
      connectionError: error ?? null
    })),
  setOpenSession: (openSession) => set({ openSession }),
  setTab: (tab) => set({ tab }),
  setDraft: (key, text) =>
    set((prev) => ({
      drafts: { ...prev.drafts, [key]: text }
    })),
  clearDraft: (key) =>
    set((prev) => {
      if (!(key in prev.drafts)) return prev
      const next = { ...prev.drafts }
      delete next[key]
      return { drafts: next }
    }),
  setPins: (pins) => set({ pins }),
  setReadPosition: (talkId, messageId) =>
    set((prev) => {
      if (prev.readPositions[talkId] === messageId) return prev
      return { readPositions: { ...prev.readPositions, [talkId]: messageId } }
    }),
  setReadPositions: (readPositions) => set({ readPositions }),
  setSidebarWidth: (sidebarWidth) => set({ sidebarWidth }),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setActiveTalk: (sessionId, talkId) =>
    set((prev) => ({
      activeTalkBySession: { ...prev.activeTalkBySession, [sessionId]: talkId }
    })),
  setOrchestrator: (orchestrator, flagNote) => set({ orchestrator, flagNote }),
  setStoppedPlan: (stoppedPlan) => set({ stoppedPlan }),
  setRemarks: (key, change) =>
    set((prev) => ({ remarks: { ...prev.remarks, [key]: change(prev.remarks[key] ?? []) } })),
  setRemarkDraft: (key, draft) =>
    set((prev) => ({ remarkDrafts: { ...prev.remarkDrafts, [key]: draft } }))
}))

export function connectStoreToBridge(): () => void {
  const bridge = window.ostio
  if (!bridge) return () => {}

  const offState = bridge.onState((state) => {
    useStore.getState().setState(state)
  })

  const offConn = bridge.onConnection((info) => {
    useStore.getState().setConnection(info.connection, info.can, info.error ?? null)
  })

  const offTerms = bridge.onTerminals((terminals) => {
    useStore.getState().setTerminals(terminals)
  })

  return () => {
    offState()
    offConn()
    offTerms()
  }
}
