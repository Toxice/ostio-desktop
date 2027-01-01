import { waitingItems, type Waiting } from '../../shared/waiting'
import type { EngineState, TerminalInfo } from '../../shared/types'
import { visibleMessages } from './unread'

export interface Moment {
  state: EngineState
  terminals: TerminalInfo[]
}

export interface AwayItem {
  at: string
  who: string
  what: string
  open:
    | { kind: 'message'; talkId: string; messageId: string }
    | { kind: 'session'; id: string; terminalId?: string }
    | { kind: 'waiting'; id: string }
}

function asks(item: Waiting): Pick<AwayItem, 'who' | 'what'> {
  if (item.kind === 'message') {
    return { who: item.messages[0]?.from || item.talk.a, what: 'Needs you: message to allow' }
  }
  if (item.kind === 'files') return { who: item.send.from, what: 'Needs you: files to send' }
  return { who: item.request.name || item.request.said_name, what: 'Needs you: wants to connect' }
}

/** What is different now, oldest first. `worked`: sessions that were seen at work in between. */
export function changes(before: Moment, after: Moment, worked: ReadonlySet<string>): AwayItem[] {
  const items: AwayItem[] = []

  const known = new Set(before.state.talks.flatMap((t) => t.messages.map((m) => m.id)))
  for (const t of after.state.talks) {
    for (const m of visibleMessages(t)) {
      if (known.has(m.id) || !m.from) continue
      items.push({
        at: m.at,
        who: `${m.from} to ${m.from === t.a ? t.b : t.a}`,
        what: m.text,
        open: { kind: 'message', talkId: t.id, messageId: m.id }
      })
    }
  }

  const waited = new Set(waitingItems(before.state).map((w) => w.id))
  for (const w of waitingItems(after.state)) {
    if (!waited.has(w.id)) items.push({ at: w.at, ...asks(w), open: { kind: 'waiting', id: w.id } })
  }

  const busy = new Set(before.state.sessions.filter((s) => s.status === 'working').map((s) => s.id))
  for (const s of after.state.sessions) {
    if (s.status === 'idle' && (busy.has(s.id) || worked.has(s.id))) {
      items.push({ at: s.seen, who: s.name, what: 'Finished.', open: { kind: 'session', id: s.id } })
    }
  }

  const ran = new Set(before.terminals.filter((t) => t.state === 'running').map((t) => t.id))
  for (const t of after.terminals) {
    if (t.state !== 'exited' || !ran.has(t.id)) continue
    items.push({
      at: new Date(t.endedAt ?? Date.now()).toISOString(),
      who: t.name,
      what: t.exitCode ? `Stopped with exit code ${t.exitCode}` : 'Ended',
      open: { kind: 'session', id: t.sessionId ?? `term:${t.id}`, terminalId: t.id }
    })
  }

  return items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}
