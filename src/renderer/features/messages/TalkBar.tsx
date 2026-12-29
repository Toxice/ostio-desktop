import { useCallback, useState } from 'react'
import { Button } from '../../ui/Button'
import { Menu } from '../../ui/Menu'
import type { Talk } from '../../../shared/types'

export interface TalkBarProps {
  talks: Talk[]
  activeTalk: Talk
  canDelivery: boolean
  onSelectTalk: (talkId: string) => void
}

function talkLabel(talk: Talk): string {
  return `${talk.a} and ${talk.b}`
}

export function TalkBar({ talks, activeTalk, canDelivery, onSelectTalk }: TalkBarProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)

  const paused = activeTalk.stopped || activeTalk.state === 'paused'
  const afterTurn = Boolean(activeTalk.after_turn_only)

  const handleTogglePause = useCallback(async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = paused
        ? await window.actum?.goOn(activeTalk.id)
        : await window.actum?.pause(activeTalk.id)
      if (res && !res.ok) {
        setError({ message: res.message, fix: res.fix })
      }
    } finally {
      setBusy(false)
    }
  }, [activeTalk.id, busy, paused])

  const handleToggleDelivery = useCallback(async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.actum?.setAfterTurn(activeTalk.id, !afterTurn)
      if (res && !res.ok) {
        setError({ message: res.message, fix: res.fix })
      }
    } finally {
      setBusy(false)
    }
  }, [activeTalk.id, afterTurn, busy])

  return (
    <div className="talkbar">
      <div className="talkbar-left">
        {talks.length > 1 ? (
          <Menu
            trigger={talkLabel(activeTalk)}
            icon="chevron-down"
            items={talks.map((t) => ({
              id: t.id,
              label: talkLabel(t),
              onSelect: () => onSelectTalk(t.id)
            }))}
          />
        ) : (
          <span className="talkbar-name">{talkLabel(activeTalk)}</span>
        )}
        {paused ? <span className="talkbar-state">Paused</span> : null}
      </div>

      <div className="talkbar-actions">
        {canDelivery ? (
          <Button kind="plain" disabled={busy} onClick={() => void handleToggleDelivery()}>
            {afterTurn ? 'Deliver: after the turn' : 'Deliver: during work'}
          </Button>
        ) : null}

        <Button
          kind="plain"
          icon={paused ? 'play' : 'pause'}
          disabled={busy}
          onClick={() => void handleTogglePause()}
        >
          {paused ? 'Continue' : 'Pause'}
        </Button>

        {error ? (
          <span className="talkbar-error" role="alert">
            {error.message}
            {error.fix ? ` ${error.fix}` : ''}
          </span>
        ) : null}
      </div>
    </div>
  )
}
