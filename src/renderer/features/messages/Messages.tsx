import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { latestVisibleMessageId, shouldClearUnread, visibleMessages } from '../../state/unread'
import type { Talk } from '../../../shared/types'
import { Button } from '../../ui/Button'
import { MessageRow } from './MessageRow'
import { Search } from './Search'
import { TalkBar } from './TalkBar'
import { Composer, type ComposerTarget } from './Composer'

const TRUNCATION_LIMIT = 100

export interface MessagesProps {
  sessionId: string
  sessionName: string
  terminalId?: string
  talks: Talk[]
  /** Of every session, for the search. */
  allTalks: Talk[]
  activeTalkId?: string
  /** A message that was opened from the search. */
  found?: { talkId: string; messageId: string } | null
  onOpenMessage: (talkId: string, messageId: string) => void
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
  allTalks,
  activeTalkId,
  found,
  onOpenMessage,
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
  const searchRef = useRef<HTMLButtonElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [searching, setSearching] = useState(false)
  const [allOf, setAllOf] = useState<string | null>(null)

  // Another conversation opens at its end, and a message from the search where it stands.
  const foundId = found && found.talkId === activeTalk?.id ? found.messageId : null
  const place = `${activeTalk?.id ?? sessionId} ${foundId ?? ''}`
  const [lastPlace, setLastPlace] = useState<string | null>(null)
  if (place !== lastPlace) {
    setLastPlace(place)
    setAtBottom(!foundId)
    setSearching(false)
  }

  // While the user reads further up, the first row stays the same and nothing moves.
  const all = activeTalk !== null && (foundId !== null || allOf === activeTalk.id)
  const firstRef = useRef<string | undefined>(undefined)
  const latest = Math.max(0, visible.length - TRUNCATION_LIMIT)
  const held = atBottom ? -1 : visible.findIndex((m) => m.id === firstRef.current)
  const start = all ? 0 : held >= 0 ? Math.min(held, latest) : latest
  const shown = visible.slice(start)
  useEffect(() => {
    firstRef.current = shown[0]?.id
  })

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

  // Older rows come in above: what the user looked at stays where it was
  const heightBeforeRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el || heightBeforeRef.current === null) return
    el.scrollTop += el.scrollHeight - heightBeforeRef.current
    heightBeforeRef.current = null
  }, [all])

  useEffect(() => {
    if (!foundId) return
    const list = listRef.current
    list?.querySelector('[data-found="true"]')?.scrollIntoView?.({ block: 'center' })
    list?.focus({ preventScroll: true })
    checkBottom()
  }, [checkBottom, foundId])

  const cameBackRef = useRef(false)
  useEffect(() => {
    if (searching || !cameBackRef.current) return
    cameBackRef.current = false
    searchRef.current?.focus()
  }, [searching])
  const closeSearch = () => {
    cameBackRef.current = true
    setSearching(false)
  }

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

  if (searching) {
    return (
      <Search
        talks={allTalks}
        onClose={closeSearch}
        onOpen={(talkId, messageId) => {
          setSearching(false)
          onOpenMessage(talkId, messageId)
        }}
      />
    )
  }

  return (
    <div className="messages-pane">
      {activeTalk ? (
        <TalkBar
          talks={talks}
          activeTalk={activeTalk}
          canDelivery={canDelivery}
          onSelectTalk={onSelectTalk}
          onSearch={() => setSearching(true)}
          searchRef={searchRef}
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
        {start > 0 ? (
          <div className="messages-older">
            <div className="messages-truncated" role="note">
              Showing the latest 100 messages
            </div>
            <Button
              kind="plain"
              onClick={() => {
                heightBeforeRef.current = listRef.current?.scrollHeight ?? null
                setAtBottom(false)
                setAllOf(activeTalk?.id ?? null)
              }}
            >
              Show older messages
            </Button>
          </div>
        ) : visible.length > 0 ? (
          <div className="messages-truncated" role="note">
            This is the beginning. Messages are kept for 7 days.
          </div>
        ) : null}

        {visible.length === 0 ? (
          (empty ?? (
            <div className="messages-empty">
              No messages yet. Agents&apos; messages to each other will appear here.
            </div>
          ))
        ) : (
          shown.map((msg) => <MessageRow key={msg.id} message={msg} found={msg.id === foundId} />)
        )}
      </div>

      <Composer draftKey={draftKey} target={target} onSendTerminal={onSendTerminal} />
    </div>
  )
}
