import type { Message, Talk } from '../../shared/types'

export function visibleMessages(talk: Talk): Message[] {
  return talk.messages.filter((m) => m.state !== 'held' && m.state !== 'refused')
}

export function latestVisibleMessageId(talk: Talk): string | undefined {
  const visible = visibleMessages(talk)
  return visible.length > 0 ? visible[visible.length - 1].id : undefined
}

export function unreadCount(talk: Talk, lastSeenId: string | undefined): number {
  const visible = visibleMessages(talk)
  if (visible.length === 0) return 0
  if (!lastSeenId) return visible.length
  const idx = visible.findIndex((m) => m.id === lastSeenId)
  if (idx < 0) return visible.length
  return visible.length - 1 - idx
}

export function shouldClearUnread(params: {
  focused: boolean
  isOpenTalk: boolean
  atBottom: boolean
}): boolean {
  return params.focused && params.isOpenTalk && params.atBottom
}
