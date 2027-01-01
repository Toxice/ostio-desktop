import { AGENTS } from '../../shared/agents'
import type { EngineState, Message, Talk } from '../../shared/types'
import type { Row } from './rows'
import { clock, isToday, when } from './time'

const SOON_MS = 60_000

export interface Delivery {
  text: string
  broken: boolean
  action?: 'open' | 'start'
}

/** The two sessions of a conversation by name; null for one that is not in the list any more. */
export type Sides = Record<string, Row | null>

/** What an ended session needs to be started again. */
export function startRequest(row: Row): { name: string; agentId: string; folder: string } | null {
  const agentId = AGENTS.find((a) => a.name === row.agent)?.id
  return agentId && row.folder ? { name: row.name, agentId, folder: row.folder } : null
}

function waits(talk: Talk, since: number, name: string, to: Row | null, now: number): Delivery | null {
  const open = { broken: false, action: 'open' } as const
  if (!to || to.ended) {
    return {
      text: `Not delivered: ${name} has ended.`,
      broken: true,
      ...(to && startRequest(to) ? { action: 'start' as const } : {})
    }
  }
  if (talk.stopped || talk.state === 'paused') {
    return { text: 'It waits because this conversation is paused.', broken: false }
  }
  if (to.state === 'working') {
    return talk.after_turn_only
      ? { text: `It waits until ${name} finishes its turn.`, ...open }
      : {
          text: `${name} is working. It gets the message at its next step or when its turn ends.`,
          ...open
        }
  }
  // The hub calls it away while it is only quiet
  if (to.agent === 'Antigravity') {
    return {
      text: `${name} sees it at its next turn, because Antigravity does not wake up for a message.`,
      ...open
    }
  }
  if (to.state === 'away') {
    return {
      text: `Not delivered yet: ${name} is away. It may have ended.`,
      broken: true,
      action: 'open'
    }
  }
  return now - since > SOON_MS
    ? { text: 'Not delivered yet. Ostio does not know why.', broken: true, action: 'open' }
    : null
}

function isRead(at: string, name: string, to: Row | null, from: Row | null, now: number): Delivery {
  const facts =
    to?.state === 'working' && !to.ended
      ? ` ${name} is working.`
      : to?.state === 'idle' && from?.state === 'idle'
        ? ' Both agents are idle.'
        : ''
  const time = clock(at) && ` ${isToday(at, now) ? 'at' : 'on'} ${when(at, now)}`
  return { text: `Read${time}. No reply yet.${facts}`, broken: false, ...(to ? { action: 'open' as const } : {}) }
}

/** What became of the last message of each side, by message id. Nothing is said about an answered one. */
export function deliveries(
  talk: Talk,
  sides: Sides,
  allowedAt: Record<string, number>,
  now = Date.now(),
  hold = false
): Map<string, Delivery> {
  const out = new Map<string, Delivery>()
  if (hold) {
    for (const m of talk.messages) {
      if (m.state === 'waiting') out.set(m.id, { text: 'Held back. Not delivered yet.', broken: false })
    }
  }
  for (const [from, to] of [
    [talk.a, talk.b],
    [talk.b, talk.a]
  ]) {
    const receiver = sides[to] ?? null
    if (receiver?.place === 'friend' || to.includes('/')) continue
    const index = talk.messages.findLastIndex((m) => m.from === from)
    const last: Message | undefined = talk.messages[index]
    if (!last || out.has(last.id)) continue
    const answered = talk.messages.slice(index + 1).some((m) => m.from === to && m.state !== 'refused')
    const line =
      last.state === 'waiting'
        ? waits(talk, allowedAt[last.id] ?? Date.parse(last.at), to, receiver, now)
        : last.state === 'read' && !answered
          ? isRead(last.read_at ?? '', to, receiver, sides[from] ?? null, now)
          : null
    if (line) out.set(last.id, line)
  }
  return out
}

/** Messages that the user has just allowed or released: how long one waits for its receiver counts from there. */
export function allowedNow(before: EngineState | null, after: EngineState): string[] {
  const released = before?.hold === true && !after.hold
  const held = new Set(
    before?.talks.flatMap((t) => t.messages.filter((m) => m.state === 'held' || (released && m.state === 'waiting')).map((m) => m.id))
  )
  if (held.size === 0) return []
  return after.talks.flatMap((t) =>
    t.messages.filter((m) => m.state === 'waiting' && held.has(m.id)).map((m) => m.id)
  )
}
