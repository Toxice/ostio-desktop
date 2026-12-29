import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { Button } from '../../ui/Button'
import { readable } from '../../state/english'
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
import type { Message, Session, Talk } from '../../../shared/types'

export interface MessageApprovalProps {
  talk: Talk
  messages: Message[]
  sessions: Session[]
  headingRef?: RefObject<HTMLHeadingElement | null>
}

export function MessageApproval({
  talk,
  messages,
  sessions,
  headingRef
}: MessageApprovalProps) {
  const ids = useMemo(() => messages.map((m) => m.id), [messages])
  const idsKey = ids.join('\0')

  const sender = messages[0]?.from || talk.a
  const recipient = sender === talk.a ? talk.b : talk.a

  const risky = useMemo(() => {
    const recipients = new Set<string>()
    for (const msg of messages) {
      const target = msg.from === talk.a ? talk.b : talk.a
      recipients.add(target)
    }
    return sessions.some((s) => recipients.has(s.name) && (s.asks || s.blind))
  }, [messages, sessions, talk.a, talk.b])

  const checkedMessages = useMemo(
    () => messages.map((m) => ({ msg: m, check: readable(m.text) })),
    [messages]
  )
  const hasNonEnglish = checkedMessages.some((entry) => !entry.check.ok)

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

  // Reset or restart guard when talk changes or new held messages arrive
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
  }, [checkScrolledToEnd, idsKey, talk.id])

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

  const readyToAllow = !hasNonEnglish && !pendingAction && canPress(guard, now)

  const handleAllowAction = useCallback(
    async (action: GuardAction, repeat: boolean) => {
      if (hasNonEnglish || inFlightRef.current || pendingAction) return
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
            ? await window.actum?.allow(talk.id, outcome.seen)
            : await window.actum?.allowEach(talk.id, outcome.seen)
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
    [guard, hasNonEnglish, pendingAction, talk.id]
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
      const res = await window.actum?.refuse(talk.id)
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
  }, [pendingAction, talk.id])

  const eachLabel = talk.each_time ? 'Allow, stop asking' : 'Allow, ask each time'

  return (
    <div className="approval-body">
      <h2 ref={headingRef} tabIndex={-1} className="approval-heading">
        {sender} wants to message {recipient}
      </h2>

      <div
        ref={scrollRef}
        className="approval-scroll"
        onScroll={checkScrolledToEnd}
        tabIndex={0}
        aria-label="Message content"
      >
        {checkedMessages.map(({ msg, check }) => (
          <div key={msg.id} className="approval-message">
            {msg.person ? (
              <span className="approval-person-note">Written by a person, not their agent</span>
            ) : null}
            <p className={check.ok ? 'approval-message-text' : 'approval-message-notice'}>
              {check.text}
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
