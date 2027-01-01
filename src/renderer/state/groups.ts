import type { Message, Talk } from '../../shared/types'
import { visibleMessages } from './unread'

const TOGETHER_MS = 10 * 60_000

export type Delivery = 'waits' | 'delivered' | 'read' | 'answered' | 'refused'

export interface Receiver {
  name: string
  talkId: string
  state: Delivery
  answer?: string
}

export interface Group {
  id: string
  text: string
  at: string
  to: Receiver[]
}

function receiver(name: string, talk: Talk, question: Message): Receiver {
  const base = { name, talkId: talk.id }
  if (question.state === 'held') return { ...base, state: 'waits' }
  if (question.state === 'refused') return { ...base, state: 'refused' }
  const later = talk.messages.slice(talk.messages.indexOf(question) + 1)
  const answer = visibleMessages({ ...talk, messages: later }).find((m) => m.from === name)
  if (answer) return { ...base, state: 'answered', answer: answer.text }
  return { ...base, state: question.state === 'read' ? 'read' : 'delivered' }
}

/** The same text from this session to two or more others within 10 minutes, oldest group first. */
export function groupsOf(name: string, talks: Talk[]): Group[] {
  const sent = talks
    .filter((t) => t.a === name || t.b === name)
    .flatMap((talk) =>
      talk.messages
        .filter((m) => m.from === name)
        .map((m) => ({ m, at: Date.parse(m.at), to: receiver(talk.a === name ? talk.b : talk.a, talk, m) }))
    )
    .sort((x, y) => x.at - y.at)

  const open = new Map<string, { since: number; group: Group }>()
  const groups: Group[] = []
  for (const { m, at, to } of sent) {
    const last = open.get(m.text)
    if (last && at - last.since <= TOGETHER_MS) {
      if (!last.group.to.some((r) => r.talkId === to.talkId)) last.group.to.push(to)
      continue
    }
    const group = { id: `group:${m.id}`, text: m.text, at: m.at, to: [to] }
    open.set(m.text, { since: at, group })
    groups.push(group)
  }
  return groups.filter((g) => g.to.length > 1)
}

export const answered = (g: Group) =>
  `${g.to.filter((r) => r.state === 'answered').length} of ${g.to.length} answered`
