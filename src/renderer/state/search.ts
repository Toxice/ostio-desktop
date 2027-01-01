import type { Message, Talk } from '../../shared/types'
import { cleanText } from './clean'
import { visibleMessages } from './unread'

export const MAX_RESULTS = 200

export interface SearchResult {
  talkId: string
  message: Message
  to: string
}

/** Delivered messages of all conversations that contain the text, newest first. */
export function searchMessages(talks: Talk[], query: string): SearchResult[] {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return []
  return talks
    .flatMap((t) =>
      visibleMessages(t)
        .filter((m) => cleanText(m.text).toLowerCase().includes(wanted))
        .map((message) => ({
          talkId: t.id,
          message,
          // What the user writes goes to both
          to: message.from === t.a ? t.b : message.from === t.b ? t.a : `${t.a} and ${t.b}`
        }))
    )
    .sort((x, y) => Date.parse(y.message.at) - Date.parse(x.message.at))
    .slice(0, MAX_RESULTS)
}
