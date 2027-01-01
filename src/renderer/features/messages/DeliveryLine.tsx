import { useState } from 'react'
import { Button } from '../../ui/Button'
import type { Delivery } from '../../state/delivery'
import type { Row } from '../../state/rows'

export interface DeliveryLineProps {
  delivery: Delivery
  receiver: Row | null
  onOpen: (row: Row) => void
  /** Gives back what went wrong. */
  onStartAgain: (row: Row) => Promise<string | null>
}

export function DeliveryLine({ delivery, receiver, onOpen, onStartAgain }: DeliveryLineProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const start = async (row: Row) => {
    setPending(true)
    setError(null)
    setError(await onStartAgain(row))
    setPending(false)
  }
  return (
    <div className="message-state" data-broken={delivery.broken ? 'true' : undefined}>
      <span>{delivery.text}</span>
      {receiver && delivery.action === 'start' ? (
        <>
          <Button kind="plain" disabled={pending} onClick={() => void start(receiver)}>
            {`Start ${receiver.name} again`}
          </Button>
          {receiver.terminalId ? (
            <Button kind="plain" onClick={() => onOpen(receiver)}>
              See its last lines
            </Button>
          ) : null}
        </>
      ) : null}
      {receiver && delivery.action === 'open' ? (
        <Button kind="plain" onClick={() => onOpen(receiver)}>
          {`Open ${receiver.name}`}
        </Button>
      ) : null}
      {error ? (
        <span className="approval-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}
