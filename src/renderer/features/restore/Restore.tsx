import { useState } from 'react'
import { findAgentDefinition } from '../../../shared/agents'
import { Button } from '../../ui/Button'
import type { RestorableSession } from '../../../shared/types'

export interface RestoreProps {
  sessions: RestorableSession[]
  onBring: (sessions: RestorableSession[]) => Promise<void>
  onFresh: () => void
}

/** At the start: which sessions of the last time come back. */
export function Restore({ sessions, onBring, onFresh }: RestoreProps) {
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const chosen = sessions.filter((_, i) => !left.has(i))

  return (
    <div className="restore">
      <h1 className="empty-state-title">Continue with your last sessions?</h1>
      <p className="empty-state-text">
        Each agent starts again in the same folder, with the same name. Nothing is shared with other
        agents until you share it.
      </p>
      <ul>
        {sessions.map((s, i) => (
          <li key={i}>
            <label>
              <input
                type="checkbox"
                checked={!left.has(i)}
                disabled={busy}
                onChange={(e) => {
                  const next = new Set(left)
                  if (e.target.checked) next.delete(i)
                  else next.add(i)
                  setLeft(next)
                }}
              />
              <span className="restore-what">
                <span className="restore-name">{s.name}</span>{' '}
                <span className="mono">{s.folder}</span>
              </span>{' '}
              <small>{findAgentDefinition(s.agentId)?.name ?? s.agentId}</small>
            </label>
          </li>
        ))}
      </ul>
      <div className="restore-buttons">
        <Button
          kind="main"
          disabled={busy || chosen.length === 0}
          onClick={() => {
            setBusy(true)
            void onBring(chosen)
          }}
        >
          {chosen.length === 1 ? 'Bring back 1 session' : `Bring back ${chosen.length} sessions`}
        </Button>
        <Button kind="plain" disabled={busy} onClick={onFresh}>
          Start fresh
        </Button>
      </div>
    </div>
  )
}

export interface NotBroughtBackProps {
  session: RestorableSession
  /** Why it could not start, when its folder is there. */
  problem: string | null
  onChoose: () => void
  onHide: () => void
}

export function NotBroughtBack({ session, problem, onChoose, onHide }: NotBroughtBackProps) {
  return (
    <div className="note-bar" data-broken="true">
      <p role="status">
        <strong>{session.name} was not brought back.</strong>{' '}
        {problem ?? (
          <>
            Its folder <span className="mono">{session.folder}</span> no longer exists.
          </>
        )}
      </p>
      {problem === null ? (
        <Button kind="plain" onClick={onChoose}>
          Choose another folder
        </Button>
      ) : null}
      <Button kind="plain" onClick={onHide}>
        Hide
      </Button>
    </div>
  )
}
