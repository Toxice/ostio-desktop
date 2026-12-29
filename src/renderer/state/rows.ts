import type { EngineState, Session, Talk, TerminalInfo } from '../../shared/types'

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

function latestSnippetForSession(sessionName: string, talks: Talk[]): string | null {
  let latestAt = -1
  let snippet: string | null = null
  for (const talk of talks) {
    if (talk.a !== sessionName && talk.b !== sessionName) continue
    for (let i = talk.messages.length - 1; i >= 0; i--) {
      const msg = talk.messages[i]
      if (msg.state === 'held' || msg.state === 'refused') continue
      const ts = Date.parse(msg.at)
      if (ts > latestAt) {
        latestAt = ts
        snippet = msg.text.replace(/\s+/g, ' ').trim()
      }
      break
    }
  }
  return snippet
}

function countUnreadForSession(
  sessionName: string,
  talks: Talk[],
  readPositions: Record<string, string>
): number {
  let total = 0
  for (const talk of talks) {
    if (talk.a !== sessionName && talk.b !== sessionName) continue
    const lastSeen = readPositions[talk.id]
    const visible = talk.messages.filter((m) => m.state !== 'held' && m.state !== 'refused')
    if (visible.length === 0) continue
    if (!lastSeen) {
      total += visible.length
      continue
    }
    const idx = visible.findIndex((m) => m.id === lastSeen)
    if (idx < 0) {
      total += visible.length
    } else {
      total += visible.length - 1 - idx
    }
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

function buildLine(
  rowState: RowState,
  needsYou: boolean,
  seenIso: string,
  snippet: string | null,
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
  return snippet || 'Working'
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

  for (const term of terminals) {
    if (term.sessionId) {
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
      const snippet = latestSnippetForSession(session.name, state.talks)
      localRows.push({
        id: session.id,
        name: session.name,
        agent: session.agent,
        folder: session.folder,
        line: buildLine(rowState, needsYou, session.seen, snippet, linked?.exitCode),
        state: rowState,
        needsYou,
        unread: countUnreadForSession(session.name, state.talks, readPositions),
        place: 'local',
        ...(linked ? { terminalId: linked.id } : {})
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
      line: buildLine(rowState, false, '', null, term.exitCode),
      state: rowState,
      needsYou: false,
      unread: 0,
      place: 'local',
      terminalId: term.id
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
        const snippet = latestSnippetForSession(fullName, state.talks)
        friendRows.push({
          id: `friend:${fullName}`,
          name: fullName,
          agent: rs.agent,
          folder: '',
          line: buildLine(rowState, needsYou, '', snippet),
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
