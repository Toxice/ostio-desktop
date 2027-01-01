import type { Message, Talk } from '../../shared/types'

/** What was said last before the first message that waits. Nobody got a refused message, so it does not count. */
export function messageBefore(talk: Talk, held: Message[]): Message | null {
  const first = Date.parse(held[0]?.at ?? '')
  return (
    talk.messages.findLast(
      (m) => m.state !== 'held' && m.state !== 'refused' && Date.parse(m.at) <= first
    ) ?? null
  )
}
