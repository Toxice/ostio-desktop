import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject
} from 'react'
import { Button } from '../../ui/Button'
import { messageBefore } from '../../state/before'
import { cleanText } from '../../state/clean'
import { findSecrets } from '../../state/secrets'
import { isToday, when } from '../../state/time'
import {
  canPress,
  contentChanged,
  newGuard,
  press,
  READING_WAIT_MS,
  seenToEnd,
  type Guard,
  type GuardAction
} from '../../state/guard'
import type { Bridge, Message, Session, Talk } from '../../../shared/types'
import { formatSize } from './FileApproval'
import { FilePreview } from './FilePreview'

export type MessageAnswers = Pick<Bridge, 'allow' | 'allowEach' | 'refuse'>

export interface MessageApprovalProps {
  talk: Talk
  messages: Message[]
  sessions: Session[]
  headingRef?: RefObject<HTMLHeadingElement | null>
  /** Where the answer goes; the hub, unless this is practice. */
  answers?: MessageAnswers
  planStopped?: boolean
  onHold?: boolean
}

/** The text in pieces, with a mark around what looks like a password. */
function withMarks(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let at = 0
  for (const { start, end } of findSecrets(text)) {
    out.push(
      text.slice(at, start),
      <mark key={start} className="secret">
        {text.slice(start, end)}
      </mark>
    )
    at = end
  }
  out.push(text.slice(at))
  return out
}

export function MessageApproval({
  talk,
  messages,
  sessions,
  headingRef,
  answers = window.ostio,
  planStopped = false,
  onHold = false
}: MessageApprovalProps) {
  const blocked = onHold
    ? 'Messages are on hold. After you release them, this one still needs your Allow.'
    : planStopped
      ? 'This plan is stopped. After you let it go on, this message still needs your Allow.'
      : null
  const ids = useMemo(() => messages.map((m) => m.id), [messages])
  const idsKey = messages.flatMap((m) => [m.id, ...(m.attachments ?? []).map((a) => a.id)]).join('\0')

  const sender = messages[0]?.from || talk.a
  const recipient = sender === talk.a ? talk.b : talk.a

  const earlier = messageBefore(talk, messages)
  const texts = useMemo(
    () => new Map(messages.map((m) => [m.id, withMarks(cleanText(m.text))])),
    [messages]
  )
  const suspicious = [...texts.values()].some((parts) => parts.length > 1)

  const risky = useMemo(() => {
    const recipients = new Set<string>()
    for (const msg of messages) {
      const target = msg.from === talk.a ? talk.b : talk.a
      recipients.add(target)
    }
    return sessions.some((s) => recipients.has(s.name) && (s.asks || s.blind))
  }, [messages, sessions, talk.a, talk.b])

  const [guard, setGuard] = useState<Guard>(() => newGuard(ids, risky, Date.now()))
  const [now, setNow] = useState<number>(() => Date.now())
  const [confirmingRefuse, setConfirmingRefuse] = useState(false)
  const [pendingAction, setPendingAction] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)

  const inFlightRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const prevTalkIdRef = useRef(talk.id)
  const prevIdsKeyRef = useRef(idsKey)
  const prevRiskyRef = useRef(risky)

  // Reset or restart guard when talk changes, or new held messages or files arrive
  useEffect(() => {
    const currentNow = Date.now()
    if (prevTalkIdRef.current !== talk.id || prevRiskyRef.current !== risky) {
      prevTalkIdRef.current = talk.id
      prevIdsKeyRef.current = idsKey
      prevRiskyRef.current = risky
      setGuard(newGuard(ids, risky, currentNow))
      setNow(currentNow)
      setConfirmingRefuse(false)
      setPendingAction(false)
      inFlightRef.current = false
      setError(null)
    } else if (prevIdsKeyRef.current !== idsKey) {
      prevIdsKeyRef.current = idsKey
      setGuard((prev) => contentChanged(prev, ids, currentNow))
      setNow(currentNow)
      setPendingAction(false)
      inFlightRef.current = false
    }
  }, [ids, idsKey, risky, talk.id])

  // Check if scroll content already reaches the bottom (short content doesn't overflow)
  const checkScrolledToEnd = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight <= 2
    if (atEnd) {
      const currentNow = Date.now()
      setGuard((prev) => seenToEnd(prev, currentNow))
      setNow(currentNow)
    }
  }, [])

  useEffect(() => {
    checkScrolledToEnd()
  }, [checkScrolledToEnd, idsKey, risky, talk.id])

  // Schedule a single timer to wake exactly when the 1-second reading wait completes
  useEffect(() => {
    if (!guard.reachedEnd || guard.waitSince === null) return
    const elapsed = Date.now() - guard.waitSince
    const remaining = READING_WAIT_MS - elapsed
    if (remaining <= 0) {
      setNow(Date.now())
      return
    }
    const timer = setTimeout(() => {
      setNow(Date.now())
    }, remaining)
    return () => clearTimeout(timer)
  }, [guard.reachedEnd, guard.waitSince])

  const readyToAllow = blocked === null && !pendingAction && canPress(guard, now)

  const handleAllowAction = useCallback(
    async (action: GuardAction, repeat: boolean) => {
      if (inFlightRef.current || pendingAction || blocked !== null) return
      const currentNow = Date.now()
      const outcome = press(guard, action, currentNow, repeat)
      setGuard(outcome.guard)
      setNow(currentNow)

      if (outcome.result !== 'send') {
        return
      }

      inFlightRef.current = true
      setPendingAction(true)
      setError(null)
      try {
        const res =
          action === 'allow'
            ? await answers?.allow(talk.id, outcome.seen)
            : await answers?.allowEach(talk.id, outcome.seen)
        if (res && !res.ok) {
          inFlightRef.current = false
          setPendingAction(false)
          setError({ message: res.message, fix: res.fix })
        }
        // On ok: true, keep buttons disabled until fresh state arrives (Review Focus #3).
      } catch (err) {
        inFlightRef.current = false
        setPendingAction(false)
        setError({
          message: err instanceof Error ? err.message : 'Could not send approval.',
          fix: 'Check that the Ostio hub is running and try again.'
        })
      }
    },
    [answers, guard, pendingAction, blocked, talk.id]
  )

  const handleActionKeyDown = (action: GuardAction) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.repeat) {
      event.preventDefault()
      void handleAllowAction(action, true)
    }
  }

  const handleRefuseConfirm = useCallback(async () => {
    if (inFlightRef.current || pendingAction) return
    inFlightRef.current = true
    setPendingAction(true)
    setError(null)
    try {
      const res = await answers?.refuse(talk.id)
      if (res && !res.ok) {
        inFlightRef.current = false
        setPendingAction(false)
        setError({ message: res.message, fix: res.fix })
      }
    } catch (err) {
      inFlightRef.current = false
      setPendingAction(false)
      setError({
        message: err instanceof Error ? err.message : 'Could not refuse conversation.',
        fix: 'Check that the Ostio hub is running and try again.'
      })
    }
  }, [answers, pendingAction, talk.id])

  const showMark = () => {
    const box = scrollRef.current
    const mark = box?.querySelector('mark')
    if (!box || !mark) return
    box.scrollTop +=
      mark.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2
  }

  const eachLabel = talk.each_time ? 'Allow, stop asking' : 'Allow, ask each time'

  return (
    <div className="approval-body">
      <h2 ref={headingRef} tabIndex={-1} className="approval-heading">
        {sender} wants to message {recipient}
      </h2>

      {blocked ? <span className="approval-person-note">{blocked}</span> : null}

      {earlier ? (
        <>
          <div className="approval-earlier">
            <span>{`${earlier.from || 'You'} wrote ${isToday(earlier.at) ? 'at' : 'on'} ${when(earlier.at)}`}</span>
            <p tabIndex={0} role="group" aria-label="Earlier message" dir="auto">
              {cleanText(earlier.text)}
            </p>
          </div>
          <span className="approval-person-note">
            {sender} {earlier.from === sender ? 'writes now:' : 'replies:'}
          </span>
        </>
      ) : (
        <p className="approval-first">This message starts the conversation.</p>
      )}

      {suspicious ? (
        <div className="approval-warning approval-secret" role="note">
          <span>
            This message may contain a password or a key. Look at the marked place before you decide.
          </span>
          <Button kind="plain" onClick={showMark}>
            Show it
          </Button>
        </div>
      ) : null}

      <div
        ref={scrollRef}
        className="approval-scroll"
        onScroll={checkScrolledToEnd}
        tabIndex={0}
        aria-label="Message content"
      >
        {messages.map((msg) => (
          <div key={msg.id} className="approval-message">
            {msg.person ? (
              <span className="approval-person-note">Written by a person, not their agent</span>
            ) : null}
            {msg.attachments && msg.attachments.length > 0 ? (
              <ul className="approval-file-list" aria-label="Attached files">
                {msg.attachments.map((file) => (
                  <li key={file.id} className="approval-file-item">
                    <FilePreview messageId={msg.id} file={file} />
                    <span className="approval-file-size tabular-nums">
                      {`${formatSize(file.size)}, from ${msg.from} to ${msg.from === talk.a ? talk.b : talk.a}`}
                    </span>
                    {/* Our own words: file.warning can come from a friend's computer. */}
                    {file.tier === 'warning' ? (
                      <p className="approval-warning">
                        This file may be a program, a script or an archive, and can change things on this computer.
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="approval-message-text" dir="auto">
              {texts.get(msg.id)}
            </p>
          </div>
        ))}
      </div>

      {guard.confirmedAction ? (
        <p className="approval-warning" role="status">
          This agent may act without asking you. Select Allow again to continue.
        </p>
      ) : null}

      {confirmingRefuse ? (
        <div className="approval-refuse-confirm" role="group" aria-label="Confirm refusal">
          <p className="approval-refuse-prompt">
            Refuse messages from {sender} for 24 hours?
          </p>
          <div className="approval-actions">
            <Button
              kind="danger"
              disabled={pendingAction}
              onClick={() => void handleRefuseConfirm()}
            >
              Refuse for 24 hours
            </Button>
            <Button
              kind="plain"
              disabled={pendingAction}
              onClick={() => setConfirmingRefuse(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="approval-actions">
          <Button
            kind="needs"
            disabled={!readyToAllow}
            onClick={() => void handleAllowAction('allow', false)}
            onKeyDown={handleActionKeyDown('allow')}
          >
            Allow
          </Button>
          <Button
            kind="plain"
            disabled={!readyToAllow}
            onClick={() => void handleAllowAction('each', false)}
            onKeyDown={handleActionKeyDown('each')}
          >
            {eachLabel}
          </Button>
          <Button
            kind="plain"
            disabled={pendingAction}
            onClick={() => setConfirmingRefuse(true)}
          >
            Refuse
          </Button>
          {error ? (
            <span className="approval-error" role="alert">
              {error.message}
              {error.fix ? ` ${error.fix}` : ''}
            </span>
          ) : null}
        </div>
      )}
    </div>
  )
}
