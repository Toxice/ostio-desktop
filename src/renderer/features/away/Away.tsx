import { useCallback, useEffect, useRef, useState } from 'react'
import { changes, type AwayItem, type Moment } from '../../state/away'
import { cleanText } from '../../state/clean'
import { clock, when } from '../../state/time'
import { Button } from '../../ui/Button'
import type { EngineState, TerminalInfo } from '../../../shared/types'

const AWAY_MS = 5 * 60_000
const MAX_LINES = 50

interface AwayList {
  from: number
  to: number
  items: AwayItem[]
}

/** The list for the last time that the window had no focus for 5 minutes, until it is hidden. */
export function useAway(
  focused: boolean,
  state: EngineState | null,
  terminals: TerminalInfo[]
): [AwayList | null, () => void] {
  const [list, setList] = useState<AwayList | null>(null)
  const leftRef = useRef<(Moment & { at: number; worked: Set<string> }) | null>(null)

  useEffect(() => {
    if (!state) return
    if (!focused) {
      leftRef.current ??= { at: Date.now(), state, terminals, worked: new Set() }
      for (const s of state.sessions) if (s.status === 'working') leftRef.current.worked.add(s.id)
      return
    }
    const left = leftRef.current
    leftRef.current = null
    if (!left || Date.now() - left.at < AWAY_MS) return
    const items = changes(left, { state, terminals }, left.worked)
    if (items.length > 0) setList({ from: left.at, to: Date.now(), items })
  }, [focused, state, terminals])

  return [list, useCallback(() => setList(null), [])]
}

export interface AwayProps extends AwayList {
  /** The ids of what waits for the user now. */
  waiting: ReadonlySet<string>
  onOpen: (item: AwayItem) => void
  onHide: () => void
}

export function Away({ from, to, items, waiting, onOpen, onHide }: AwayProps) {
  const iso = (ms: number) => new Date(ms).toISOString()
  return (
    <section className="away" aria-label="While you were away">
      <div className="away-head">
        <h2>{`While you were away, ${when(iso(from), to)} to ${clock(iso(to))}`}</h2>
        <Button
          kind="plain"
          icon="x"
          iconOnly
          aria-label="Hide the list"
          title="Hide the list"
          onClick={onHide}
        />
      </div>
      <ul>
        {items.slice(0, MAX_LINES).map((item) => (
          <li key={`${item.who}:${Object.values(item.open).join(':')}`}>
            <button
              type="button"
              className="away-row"
              data-needs={
                item.open.kind === 'waiting' && waiting.has(item.open.id) ? 'true' : undefined
              }
              onClick={() => onOpen(item)}
            >
              <time className="tabular-nums" dateTime={item.at}>
                {clock(item.at)}
              </time>{' '}
              <b>{item.who}</b> <span dir="auto">{cleanText(item.what)}</span>
            </button>
          </li>
        ))}
        {items.length > MAX_LINES ? (
          <li className="away-more">{`and ${items.length - MAX_LINES} more`}</li>
        ) : null}
      </ul>
    </section>
  )
}
