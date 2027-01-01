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
import type { Message, Talk } from '../../../shared/types'
import { Button } from '../../ui/Button'
import { Menu } from '../../ui/Menu'
import { answered, groupsOf } from '../../state/groups'
import { deliveries } from '../../state/delivery'
import type { Row } from '../../state/rows'
import { useStore } from '../../state/store'
import { DeliveryLine } from './DeliveryLine'
import { Group } from './Group'
import { MessageRow } from './MessageRow'
import { Search } from './Search'
import { TalkBar, talkLabel } from './TalkBar'
import { Composer, type ComposerTarget } from './Composer'

const TRUNCATION_LIMIT = 100
// The hub deletes a message after 7 days
const NEARLY_DELETED_MS = 6 * 24 * 60 * 60_000
const GROUP_FIRST_MS = 24 * 60 * 60_000

export interface MessagesProps {
  sessionId: string
  sessionName: string
  terminalId?: string
  talks: Talk[]
  /** Of every session, for the search. */
  allTalks: Talk[]
  /** All sessions in the list. */
  rows: Row[]
  activeTalkId?: string
  /** A message that was opened from the search. */
  found?: { talkId: string; messageId: string } | null
  onOpenMessage: (talkId: string, messageId: string) => void
  /** The id of a conversation or of a group. */
  onSelectTalk: (id: string) => void
  /** Brings up the card of the message that waits in this conversation. */
  onOpenWaiting: (talkId: string) => void
  onOpenTerminal: (row: Row) => void
  /** Gives back what went wrong. */
  onStartAgain: (row: Row) => Promise<string | null>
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
  rows,
  activeTalkId,
  found,
  onOpenMessage,
  onSelectTalk,
  onOpenWaiting,
  onOpenTerminal,
  onStartAgain,
  canDelivery,
  windowFocused,
  empty,
  onMarkRead,
  onSendTerminal
}: MessagesProps) {
  const groups = useMemo(() => groupsOf(sessionName, talks).reverse(), [sessionName, talks])
  const activeGroup = useMemo(() => {
    const chosen = groups.find((g) => g.id === activeTalkId)
    if (chosen || talks.some((t) => t.id === activeTalkId)) return chosen ?? null
    // Nothing chosen: a question to several agents comes first while it is new
    const [newest] = groups
    return newest && Date.now() - Date.parse(newest.at) < GROUP_FIRST_MS ? newest : null
  }, [activeTalkId, groups, talks])
  const activeTalk = useMemo(
    () => (activeGroup ? null : (talks.find((t) => t.id === activeTalkId) ?? talks[0] ?? null)),
    [activeGroup, activeTalkId, talks]
  )
  const groupLabel = (g: (typeof groups)[number]) => `${sessionName} to ${g.to.length} sessions`
  const choices = [
    ...groups.map((g) => ({
      id: g.id,
      label: `${groupLabel(g)}, ${answered(g)}`,
      onSelect: () => onSelectTalk(g.id)
    })),
    ...talks.map((t) => ({ id: t.id, label: talkLabel(t), onSelect: () => onSelectTalk(t.id) }))
  ]

  const visible = useMemo(
    () => (activeTalk ? visibleMessages(activeTalk) : []),
    [activeTalk]
  )

  const allowedAt = useStore((s) => s.allowedAt)
  const sides = activeTalk
    ? Object.fromEntries(
        [activeTalk.a, activeTalk.b].map((name) => [name, rows.find((r) => r.name === name) ?? null])
      )
    : {}
  const onHold = useStore((s) => s.state?.hold)
  const lines = activeTalk ? deliveries(activeTalk, sides, allowedAt, Date.now(), onHold) : null
  const statusOf = (msg: Message) => {
    const delivery = activeTalk && lines?.get(msg.id)
    if (!delivery) return undefined
    const receiver = sides[msg.from === activeTalk.a ? activeTalk.b : activeTalk.a]
    return (
      <DeliveryLine
        delivery={delivery}
        receiver={receiver}
        onOpen={onOpenTerminal}
        onStartAgain={onStartAgain}
      />
    )
  }

  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLButtonElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [searching, setSearching] = useState(false)
  const [allOf, setAllOf] = useState<string | null>(null)

  // Another conversation opens at its end, and a message from the search where it stands.
  const foundId = found && found.talkId === activeTalk?.id ? found.messageId : null
  const place = `${activeTalk?.id ?? activeGroup?.id ?? sessionId} ${foundId ?? ''}`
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
  const hadMore =
    visible.length > TRUNCATION_LIMIT ||
    (visible.length > 0 && Date.now() - Date.parse(visible[0].at) > NEARLY_DELETED_MS)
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
  }, [atBottom, visible.length, activeTalk?.id, searching])

  // Older rows come in above: what the user looked at stays where it was
  const heightBeforeRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el || heightBeforeRef.current === null) return
    el.scrollTop += el.scrollHeight - heightBeforeRef.current
    heightBeforeRef.current = null
  }, [all])

  useEffect(() => {
    if (!foundId || searching) return
    const list = listRef.current
    list?.querySelector('[data-found="true"]')?.scrollIntoView?.({ block: 'center' })
    list?.focus({ preventScroll: true })
    checkBottom()
  }, [checkBottom, foundId, searching])

  const cameBackRef = useRef(false)
  useEffect(() => {
    if (searching || !cameBackRef.current) return
    cameBackRef.current = false
    searchRef.current?.focus()
  }, [searching])
  const closeSearch = () => {
    cameBackRef.current = true
    setAtBottom(true)
    setSearching(false)
  }

  // Clear unread only when window is focused, talk is open, and list is at bottom
  useEffect(() => {
    if (!activeTalk || searching) return
    const latestId = latestVisibleMessageId(activeTalk)
    if (!latestId) return
    if (shouldClearUnread({ focused: windowFocused, isOpenTalk: true, atBottom })) {
      onMarkRead(activeTalk.id, latestId)
    }
  }, [activeTalk, atBottom, onMarkRead, searching, visible.length, windowFocused])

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

  if (activeGroup) {
    return (
      <div className="messages-pane">
        <div className="talkbar">
          <div className="talkbar-left">
            <Menu trigger={groupLabel(activeGroup)} icon="chevron-down" items={choices} />
            <span className="group-count" role="status">
              {answered(activeGroup)}
            </span>
          </div>
          <Button ref={searchRef} kind="plain" icon="search" onClick={() => setSearching(true)}>
            Search messages
          </Button>
        </div>
        <Group
          from={sessionName}
          group={activeGroup}
          onOpenTalk={onSelectTalk}
          onOpenWaiting={onOpenWaiting}
        />
      </div>
    )
  }

  return (
    <div className="messages-pane">
      {activeTalk ? (
        <TalkBar
          choices={choices}
          activeTalk={activeTalk}
          canDelivery={canDelivery}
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
        ) : hadMore ? (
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
          shown.map((msg) => (
            <MessageRow
              key={msg.id}
              message={msg}
              found={msg.id === foundId}
              status={statusOf(msg)}
            />
          ))
        )}
      </div>

      <Composer draftKey={draftKey} target={target} onSendTerminal={onSendTerminal} />
    </div>
  )
}
