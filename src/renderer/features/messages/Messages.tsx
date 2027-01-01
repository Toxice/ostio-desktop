import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { latestVisibleMessageId, shouldClearUnread, visibleMessages } from '../../state/unread'
import type { Talk } from '../../../shared/types'
import { MessageRow } from './MessageRow'
import { TalkBar } from './TalkBar'
import { Composer, type ComposerTarget } from './Composer'

const TRUNCATION_LIMIT = 100

export interface MessagesProps {
  sessionId: string
  sessionName: string
  terminalId?: string
  talks: Talk[]
  activeTalkId?: string
  onSelectTalk: (talkId: string) => void
  canDelivery: boolean
  windowFocused: boolean
  /** Stands in for "No messages yet". */
  empty?: ReactNode
  onMarkRead: (talkId: string, messageId: string) => void
  onSendTerminal?: (
    terminalId: string,
    text: string
  ) => Promise<{ ok: boolean; message?: string; fix?: string }>
}

export function Messages({
  sessionId,
  sessionName,
  terminalId,
  talks,
  activeTalkId,
  onSelectTalk,
  canDelivery,
  windowFocused,
  empty,
  onMarkRead,
  onSendTerminal
}: MessagesProps) {
  const activeTalk = useMemo(
    () => talks.find((t) => t.id === activeTalkId) ?? talks[0] ?? null,
    [activeTalkId, talks]
  )

  const visible = useMemo(
    () => (activeTalk ? visibleMessages(activeTalk) : []),
    [activeTalk]
  )

  const listRef = useRef<HTMLDivElement>(null)
  const [atBottom, setAtBottom] = useState(true)

  const checkBottom = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 8
    setAtBottom(bottom)
  }, [])

  // Auto-scroll when already at the bottom and new messages arrive
  useEffect(() => {
    const el = listRef.current
    if (el && atBottom) {
      el.scrollTop = el.scrollHeight
    }
  }, [atBottom, visible.length, activeTalk?.id])

  // Clear unread only when window is focused, talk is open, and list is at bottom
  useEffect(() => {
    if (!activeTalk) return
    const latestId = latestVisibleMessageId(activeTalk)
    if (!latestId) return
    if (shouldClearUnread({ focused: windowFocused, isOpenTalk: true, atBottom })) {
      onMarkRead(activeTalk.id, latestId)
    }
  }, [activeTalk, atBottom, onMarkRead, visible.length, windowFocused])

  const target: ComposerTarget = activeTalk
    ? { kind: 'talk', talk: activeTalk }
    : terminalId
      ? { kind: 'terminal', terminalId, name: sessionName }
      : { kind: 'copy' }

  const draftKey = activeTalk ? `talk:${activeTalk.id}` : `session:${sessionId}`

  return (
    <div className="messages-pane">
      {activeTalk ? (
        <TalkBar
          talks={talks}
          activeTalk={activeTalk}
          canDelivery={canDelivery}
          onSelectTalk={onSelectTalk}
        />
      ) : null}

      <div
        ref={listRef}
        className="messages-list"
        role="region"
        aria-label="Messages"
        tabIndex={0}
        onScroll={checkBottom}
      >
        {visible.length >= TRUNCATION_LIMIT ? (
          <div className="messages-truncated" role="note">
            Showing the latest 100 messages
          </div>
        ) : null}

        {visible.length === 0 ? (
          (empty ?? (
            <div className="messages-empty">
              No messages yet. Agents&apos; messages to each other will appear here.
            </div>
          ))
        ) : (
          visible.map((msg) => <MessageRow key={msg.id} message={msg} />)
        )}
      </div>

      <Composer draftKey={draftKey} target={target} onSendTerminal={onSendTerminal} />
    </div>
  )
}
