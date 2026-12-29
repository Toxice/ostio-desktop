import type {
  ConnectionRequest,
  EngineCapabilities,
  EngineState,
  Message,
  PendingSend,
  Talk
} from '../../shared/types'

export type Waiting =
  | { kind: 'message'; id: string; talk: Talk; messages: Message[]; at: string }
  | { kind: 'files'; id: string; send: PendingSend; at: string }
  | { kind: 'connect'; id: string; request: ConnectionRequest; at: string }

function toTime(iso: string): number {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function waitingItems(state: EngineState | null, can?: EngineCapabilities): Waiting[] {
  if (!state) return []
  const items: Waiting[] = []

  for (const talk of state.talks) {
    const held = talk.messages.filter((m) => m.state === 'held')
    if (held.length > 0) {
      let oldest = held[0].at
      let oldestTs = toTime(oldest)
      for (let i = 1; i < held.length; i++) {
        const ts = toTime(held[i].at)
        if (ts < oldestTs) {
          oldestTs = ts
          oldest = held[i].at
        }
      }
      items.push({
        kind: 'message',
        id: `message:${talk.id}`,
        talk,
        messages: held,
        at: oldest
      })
    }
  }

  if (can?.files !== false) {
    for (const send of state.pending_sends ?? []) {
      items.push({
        kind: 'files',
        id: `files:${send.id}`,
        send,
        at: send.created_at
      })
    }
  }

  for (const request of state.requests) {
    items.push({
      kind: 'connect',
      id: `connect:${request.id}`,
      request,
      at: request.asked
    })
  }

  items.sort((a, b) => {
    const diff = toTime(a.at) - toTime(b.at)
    if (diff !== 0) return diff
    return a.id.localeCompare(b.id)
  })

  return items
}
