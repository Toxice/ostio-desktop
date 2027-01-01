import { useState } from 'react'
import { Button } from '../../ui/Button'

export interface StoppedBarProps {
  agent: string
  exitCode: number
  /** Gives back what went wrong. Missing when it is not known how to start this agent. */
  onStartAgain?: () => Promise<string | null>
}

/** Above the last lines of a terminal whose program broke off. */
export function StoppedBar({ agent, exitCode, onStartAgain }: StoppedBarProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="note-bar" data-broken="true">
      <p role="status">
        <strong>{`${agent} stopped with exit code ${exitCode}.`}</strong> These are the last lines of
        its terminal. Files in the folder stay as they are.
      </p>
      {error ? (
        <span className="approval-error" role="alert">
          {error}
        </span>
      ) : null}
      {onStartAgain ? (
        <Button
          kind="plain"
          disabled={pending}
          onClick={async () => {
            setPending(true)
            setError(null)
            setError(await onStartAgain())
            setPending(false)
          }}
        >
          Start again
        </Button>
      ) : null}
    </div>
  )
}
