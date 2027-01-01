import { useCallback, useRef, useState } from 'react'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import type { Talk } from '../../../shared/types'

/** What was tried, and why it did not work. */
interface HoldProblem {
  on: boolean
  text: string
}

export function useHold() {
  const [problem, setProblem] = useState<HoldProblem | null>(null)
  const busy = useRef(false)
  const set = useCallback(async (on: boolean) => {
    if (busy.current) return
    busy.current = true
    setProblem(null)
    try {
      const res = await window.ostio?.setHold(on)
      if (!res) setProblem({ on, text: 'Bridge unavailable.' })
      else if (!res.ok) setProblem({ on, text: `${res.message} ${res.fix}`.trim() })
    } catch {
      setProblem({ on, text: 'The hub did not answer.' })
    } finally {
      busy.current = false
    }
  }, [])
  return { set, problem }
}

/** `on` is what the hub says, never what was only asked of it. */
export function HoldButton({ on, onSet }: { on: boolean; onSet: (on: boolean) => void }) {
  return (
    <div className="hold no-drag">
      {on ? (
        <span className="hold-state">
          <Icon name="pause" />
          <span className="hold-state-text">Messages on hold</span>
        </span>
      ) : null}
      <Button
        kind="plain"
        icon={on ? 'play' : 'pause'}
        title={on ? 'Release' : 'Hold all messages'}
        onClick={() => onSet(!on)}
      >
        <span className="titlebar-label">{on ? 'Release' : 'Hold all messages'}</span>
      </Button>
    </div>
  )
}

export function HoldNote({ on, talks, problem }: { on: boolean; talks: Talk[]; problem: HoldProblem | null }) {
  const back = talks.flatMap((t) => t.messages).filter((m) => m.state === 'waiting').length
  return (
    <>
      {on ? (
        <div className="note-bar">
          <p role="status">
            <strong>No agent receives a message until you release them.</strong> The agents themselves keep
            working.
            {back > 0 ? <span>{back === 1 ? ' 1 message is held back.' : ` ${back} messages are held back.`}</span> : null}
          </p>
        </div>
      ) : null}
      {problem && problem.on !== on ? (
        <div className="note-bar" data-broken="true">
          <p role="alert">
            <strong>{on ? 'Messages are still on hold.' : 'Messages are not on hold.'}</strong> {problem.text}
          </p>
        </div>
      ) : null}
    </>
  )
}
