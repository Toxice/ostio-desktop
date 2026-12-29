import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Button } from '../../ui/Button'
import { cleanText } from '../../state/clean'
import type { ConnectionRequest, Session } from '../../../shared/types'

const DEFAULT_PER_HOUR = 60

export interface ConnectApprovalProps {
  request: ConnectionRequest
  sessions: Session[]
  headingRef?: RefObject<HTMLHeadingElement | null>
}

export function ConnectApproval({ request, sessions, headingRef }: ConnectApprovalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [back, setBack] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)
  const inFlightRef = useRef(false)

  useEffect(() => {
    setSelectedIds([])
    setBack(false)
    setPending(false)
    setError(null)
    inFlightRef.current = false
  }, [request.id])

  const toggleSession = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleConfirm = useCallback(async () => {
    if (inFlightRef.current || pending) return
    inFlightRef.current = true
    setPending(true)
    setError(null)
    try {
      const res = await window.actum?.confirmRequest(request.id, {
        allowed: [],
        sessions: selectedIds,
        per_hour: DEFAULT_PER_HOUR,
        back: request.back_invite ? back : false
      })
      if (res && !res.ok) {
        inFlightRef.current = false
        setPending(false)
        setError({ message: res.message, fix: res.fix })
      }
    } catch (err) {
      inFlightRef.current = false
      setPending(false)
      setError({
        message: err instanceof Error ? err.message : 'Could not confirm connection.',
        fix: 'Check that the Ostio hub is running and try again.'
      })
    }
  }, [back, pending, request.back_invite, request.id, selectedIds])

  const handleRefuse = useCallback(async () => {
    if (inFlightRef.current || pending) return
    inFlightRef.current = true
    setPending(true)
    setError(null)
    try {
      const res = await window.actum?.refuseRequest(request.id)
      if (res && !res.ok) {
        inFlightRef.current = false
        setPending(false)
        setError({ message: res.message, fix: res.fix })
      }
    } catch (err) {
      inFlightRef.current = false
      setPending(false)
      setError({
        message: err instanceof Error ? err.message : 'Could not refuse connection.',
        fix: 'Check that the Ostio hub is running and try again.'
      })
    }
  }, [pending, request.id])

  const displayName = request.name || request.said_name

  return (
    <div className="approval-body">
      <h2 ref={headingRef} tabIndex={-1} className="approval-heading">
        <bdi>{cleanText(displayName)}</bdi> wants to connect
      </h2>

      <div className="approval-connect-meta">
        {request.address ? <span className="mono">{request.address}</span> : null}
        {request.check ? (
          <span>
            Check code: <strong className="mono">{request.check}</strong>
          </span>
        ) : null}
      </div>

      {sessions.length > 0 ? (
        <fieldset className="approval-session-picker">
          <legend className="approval-picker-legend">Sessions to share</legend>
          {sessions.map((session) => (
            <label key={session.id} className="approval-checkbox-row">
              <input
                type="checkbox"
                checked={selectedIds.includes(session.id)}
                disabled={pending}
                onChange={() => toggleSession(session.id)}
              />
              <span>{session.name}</span>
              <span className="approval-session-agent">{session.agent}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {request.back_invite ? (
        <label className="approval-checkbox-row">
          <input
            type="checkbox"
            checked={back}
            disabled={pending}
            onChange={(e) => setBack(e.target.checked)}
          />
          <span>Also connect back</span>
        </label>
      ) : null}

      <div className="approval-actions">
        <Button kind="needs" disabled={pending} onClick={() => void handleConfirm()}>
          Allow
        </Button>
        <Button kind="plain" disabled={pending} onClick={() => void handleRefuse()}>
          Refuse
        </Button>
        {error ? (
          <span className="approval-error" role="alert">
            {error.message}
            {error.fix ? ` ${error.fix}` : ''}
          </span>
        ) : null}
      </div>
    </div>
  )
}
