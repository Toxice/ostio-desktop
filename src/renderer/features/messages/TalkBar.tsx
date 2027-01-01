import { useState, type Ref } from 'react'
import { Button } from '../../ui/Button'
import { Menu, type MenuItem } from '../../ui/Menu'
import type { ActionResult, Bridge, Talk } from '../../../shared/types'

export interface TalkBarProps {
  /** Everything this session can show here; a menu when there is more than one. */
  choices: MenuItem[]
  activeTalk: Talk
  canDelivery: boolean
  onSearch: () => void
  searchRef: Ref<HTMLButtonElement>
}

export function talkLabel(talk: Talk): string {
  return `${talk.a} and ${talk.b}`
}

export function TalkBar({ choices, activeTalk, canDelivery, onSearch, searchRef }: TalkBarProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)

  const paused = activeTalk.stopped || activeTalk.state === 'paused'
  const afterTurn = Boolean(activeTalk.after_turn_only)
  const eachTime = activeTalk.each_time

  const act = async (call: (bridge: Bridge) => Promise<ActionResult>) => {
    if (busy || !window.ostio) return
    setBusy(true)
    setError(null)
    try {
      const res = await call(window.ostio)
      if (!res.ok) setError({ message: res.message, fix: res.fix })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="talkbar">
      <div className="talkbar-left">
        {choices.length > 1 ? (
          <Menu trigger={talkLabel(activeTalk)} icon="chevron-down" items={choices} />
        ) : (
          <span className="talkbar-name">{talkLabel(activeTalk)}</span>
        )}
        {paused ? <span className="talkbar-state">Paused</span> : null}
      </div>

      <div className="talkbar-actions">
        <Button ref={searchRef} kind="plain" icon="search" onClick={onSearch}>
          Search messages
        </Button>
        {canDelivery ? (
          <Button kind="plain" disabled={busy} onClick={() => void act((b) => b.setAfterTurn(activeTalk.id, !afterTurn))}>
            {afterTurn ? 'Deliver: after the turn' : 'Deliver: during work'}
          </Button>
        ) : null}

        {activeTalk.allowed ? (
          <>
            {eachTime ? <span className="each-state">Every message waits for you</span> : null}
            <Button
              kind="plain"
              disabled={busy}
              onClick={() => void act((b) => b.askEachTime(activeTalk.id, !eachTime))}
            >
              {eachTime ? 'Stop asking' : 'Ask me each time'}
            </Button>
          </>
        ) : null}

        <Button
          kind="plain"
          icon={paused ? 'play' : 'pause'}
          disabled={busy}
          onClick={() => void act((b) => (paused ? b.goOn(activeTalk.id) : b.pause(activeTalk.id)))}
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
