import { useRef, useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Icon } from '../../ui/Icon'
import { dayAndTime } from '../../state/time'
import type { Session, Talk } from '../../../shared/types'

export function AllowedButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button kind="plain" className="no-drag" title="Allowed conversations" onClick={onOpen}>
      <span className="titlebar-small-icon">
        <Icon name="shield-check" />
      </span>
      <span className="titlebar-label">Allowed conversations</span>
    </Button>
  )
}

/** What happens to the next message. From another person, the hub asks for every one to a session that can act without its user. */
function asking(talk: Talk, sessions: Session[]): string {
  if (talk.each_time) return 'Ostio asks each time.'
  const far = [talk.a, talk.b].some((name) => name.includes('/'))
  const loose = [talk.a, talk.b].filter((name) => far && sessions.some((s) => s.name === name && s.asks))
  return loose.length > 0
    ? `Ostio asks for each message to ${loose.join(' and ')}.`
    : 'Ostio does not ask again.'
}

export interface AllowedProps {
  open: boolean
  talks: Talk[]
  sessions: Session[]
  onClose: () => void
}

/** Each opening starts anew, without the question or the answer of the last one. */
export function Allowed({ open, talks, sessions, onClose }: AllowedProps) {
  return (
    <Dialog open={open} title="Allowed conversations" onClose={onClose}>
      <List talks={talks} sessions={sessions} />
    </Dialog>
  )
}

function List({ talks, sessions }: Pick<AllowedProps, 'talks' | 'sessions'>) {
  const [question, setQuestion] = useState<string | null>(null)
  /** The row whose question was cancelled gets the focus back. */
  const [cancelled, setCancelled] = useState<string | null>(null)
  const [taken, setTaken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const allowed = talks.filter((t) => t.allowed)

  const ask = (id: string | null) => {
    setCancelled(id === null ? question : null)
    setQuestion(id)
    setTaken(null)
    setError(null)
  }

  const takeBack = async (talk: Talk) => {
    if (busy.current) return
    busy.current = true
    setError(null)
    try {
      const res = await window.ostio?.takeBack(talk.id)
      if (res?.ok) {
        setQuestion(null)
        setTaken(`${talk.a} and ${talk.b}`)
        bodyRef.current?.closest('dialog')?.querySelector<HTMLElement>('[aria-label="Close"]')?.focus()
      } else setError(res ? `${res.message} ${res.fix}`.trim() : 'Bridge unavailable.')
    } catch {
      setError('The hub did not answer.')
    } finally {
      busy.current = false
    }
  }

  return (
    <div ref={bodyRef}>
      {taken ? (
        <p className="dialog-text" role="status">
          {`Taken back. The next message between ${taken} waits for you. Messages that were already delivered cannot be called back.`}
        </p>
      ) : null}
      {allowed.length === 0 ? (
        <p className="dialog-text">No conversation is allowed. Every message waits for you.</p>
      ) : (
        <ul className="allowed">
          {allowed.map((talk) => (
            <li key={talk.id}>
              <div className="allowed-top">
                <div className="allowed-who">
                  <strong>{`${talk.a} and ${talk.b}`}</strong>
                  <span>{`Allowed${talk.allowed_at ? ` ${dayAndTime(talk.allowed_at)}` : ''}. ${asking(talk, sessions)}`}</span>
                </div>
                {question === talk.id ? (
                  <>
                    <Button key="take" kind="danger" onClick={() => void takeBack(talk)}>
                      Take back
                    </Button>
                    <Button key="keep" kind="plain" autoFocus onClick={() => ask(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button key="ask" kind="plain" autoFocus={cancelled === talk.id} onClick={() => ask(talk.id)}>
                    Take back
                  </Button>
                )}
              </div>
              {question === talk.id ? (
                <p>The next message will wait for you. Messages already delivered cannot be called back.</p>
              ) : null}
              {question === talk.id && error ? (
                <p className="approval-error" role="alert">
                  {error}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
