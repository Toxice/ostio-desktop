import type { EngineState, Session, Talk, TerminalInfo } from '../../shared/types'
import { unreadCount } from './unread'

export type RowState = 'working' | 'idle' | 'away' | 'broken'

export interface Row {
  id: string
  name: string
  agent: string
  folder: string
  line: string
  state: RowState
  needsYou: boolean
  unread: number
  place: 'local' | 'friend'
  terminalId?: string
  /** Its terminal has ended, whatever the hub still says about the session. */
  ended?: boolean
}

export function folderBasename(folder: string): string {
  if (!folder) return ''
  const trimmed = folder.replace(/[\\/]+$/, '')
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] || trimmed
}

function normalizeStatus(status: string): RowState {
  if (status === 'working' || status === 'idle' || status === 'away' || status === 'broken') {
    return status
  }
  return 'idle'
}

function idleText(seenIso: string): string {
  const ts = Date.parse(seenIso)
  if (Number.isNaN(ts)) return 'Idle'
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  return mins >= 1 ? `Idle ${mins} min` : 'Idle'
}

function buildLine(
  rowState: RowState,
  needsYou: boolean,
  seenIso: string,
  exitCode?: number
): string {
  if (needsYou) return 'Needs you'
  if (rowState === 'broken') {
    return typeof exitCode === 'number' && exitCode !== 0
      ? `Stopped with exit code ${exitCode}`
      : 'Stopped with an error'
  }
  if (rowState === 'away') return 'Away'
  if (rowState === 'idle') return idleText(seenIso)
  return 'Working'
}

export function rowsEqual(a: Row[], b: Row[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.agent !== y.agent ||
      x.folder !== y.folder ||
      x.line !== y.line ||
      x.state !== y.state ||
      x.needsYou !== y.needsYou ||
      x.unread !== y.unread ||
      x.place !== y.place ||
      x.terminalId !== y.terminalId ||
      x.ended !== y.ended
    ) {
      return false
    }
  }
  return true
}

function countUnreadForSession(
  sessionName: string,
  talks: Talk[],
  readPositions: Record<string, string>
): number {
  let total = 0
  for (const talk of talks) {
    if (talk.a !== sessionName && talk.b !== sessionName) continue
    total += unreadCount(talk, readPositions[talk.id])
  }
  return total
}

function sessionNeedsYou(session: Session, state: EngineState): boolean {
  for (const talk of state.talks) {
    if (talk.a !== session.name && talk.b !== session.name) continue
    if (talk.messages.some((m) => m.state === 'held')) return true
  }
  for (const send of state.pending_sends ?? []) {
    if (send.from === session.name || send.to === session.name) return true
  }
  return false
}

export function buildRows(
  state: EngineState | null,
  terminals: TerminalInfo[],
  pins: string[],
  readPositions: Record<string, string> = {}
): Row[] {
  const localRows: Row[] = []
  const linkedTerminalIds = new Set<string>()
  const terminalBySession = new Map<string, TerminalInfo>()

  const sessionIds = new Set(state?.sessions.map((s) => s.id))
  for (const term of terminals) {
    // The list of terminals can arrive before the session it names, or outlive it.
    if (term.sessionId && sessionIds.has(term.sessionId)) {
      terminalBySession.set(term.sessionId, term)
      linkedTerminalIds.add(term.id)
    }
  }

  if (state) {
    for (const session of state.sessions) {
      const linked = terminalBySession.get(session.id)
      const needsYou = sessionNeedsYou(session, state)
      const rowState: RowState =
        linked && linked.state === 'exited' && (linked.exitCode ?? 0) !== 0
          ? 'broken'
          : normalizeStatus(session.status)
      localRows.push({
        id: session.id,
        name: session.name,
        agent: session.agent,
        folder: session.folder,
        line: buildLine(rowState, needsYou, session.seen, linked?.exitCode),
        state: rowState,
        needsYou,
        unread: countUnreadForSession(session.name, state.talks, readPositions),
        place: 'local',
        ...(linked ? { terminalId: linked.id } : {}),
        ...(linked?.state === 'exited' ? { ended: true } : {})
      })
    }
  }

  for (const term of terminals) {
    if (linkedTerminalIds.has(term.id)) continue
    const rowState: RowState =
      term.state === 'exited' ? ((term.exitCode ?? 0) !== 0 ? 'broken' : 'idle') : 'working'
    localRows.push({
      id: `term:${term.id}`,
      name: term.name,
      agent: term.agent,
      folder: term.folder,
      line: buildLine(rowState, false, '', term.exitCode),
      state: rowState,
      needsYou: false,
      unread: 0,
      place: 'local',
      terminalId: term.id,
      ...(term.state === 'exited' ? { ended: true } : {})
    })
  }

  // Fixed order: pinned first (in pin order), then unpinned in their creation/list order.
  const pinIndex = new Map<string, number>()
  pins.forEach((id, idx) => pinIndex.set(id, idx))

  const pinnedLocal: Row[] = []
  const unpinnedLocal: Row[] = []
  for (const row of localRows) {
    if (pinIndex.has(row.id)) {
      pinnedLocal.push(row)
    } else {
      unpinnedLocal.push(row)
    }
  }
  pinnedLocal.sort((a, b) => (pinIndex.get(a.id) ?? 0) - (pinIndex.get(b.id) ?? 0))

  const friendRows: Row[] = []
  if (state) {
    for (const person of state.remote) {
      for (const rs of person.sessions) {
        const fullName = `${person.name}/${rs.name}`
        const rowState: RowState = person.online ? normalizeStatus(rs.status) : 'away'
        const needsYou = state.talks.some(
          (t) => (t.a === fullName || t.b === fullName) && t.messages.some((m) => m.state === 'held')
        )
        friendRows.push({
          id: `friend:${fullName}`,
          name: fullName,
          agent: rs.agent,
          folder: '',
          line: buildLine(rowState, needsYou, ''),
          state: rowState,
          needsYou,
          unread: countUnreadForSession(fullName, state.talks, readPositions),
          place: 'friend'
        })
      }
    }
  }

  return [...pinnedLocal, ...unpinnedLocal, ...friendRows]
}

/** The open row. Sharing a terminal, or ending that, gives its row another id: the terminal tells it is the same. */
export function openRow(
  rows: Row[],
  openId: string | null,
  terminalId: string | undefined
): Row | null {
  return (
    rows.find((r) => r.id === openId) ??
    (terminalId ? rows.find((r) => r.terminalId === terminalId) : undefined) ??
    rows[0] ??
    null
  )
}
