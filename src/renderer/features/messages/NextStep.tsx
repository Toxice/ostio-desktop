import { useState } from 'react'
import { Button } from '../../ui/Button'
import type { Row } from '../../state/rows'

export type Step = { kind: 'share'; other?: Row } | { kind: 'ask'; other: Row }

const isShared = (row: Row) => !row.id.startsWith('term:')

/** What is left to do before the first message. Nothing, once there is a conversation. */
export function nextStep(row: Row, rows: Row[], conversations: number): Step | null {
  if (conversations > 0 || row.place !== 'local' || !isShared(row)) return null
  const others = rows.filter((r) => r.id !== row.id)
  const shared = others.find(isShared)
  if (shared) return { kind: 'ask', other: shared }
  return others[0] ? { kind: 'share', other: others[0] } : { kind: 'share' }
}

export interface NextStepProps {
  row: Row
  step: Step
  /** One line above the terminal; otherwise it fills the empty list of messages. */
  bar?: boolean
  onOpen: (id: string) => void
  onNew: () => void
  /** Writes into the terminal of this session and does not press Enter. The answer is what went wrong. */
  onPut?: (text: string) => Promise<string | null>
}

export function NextStep({ row, step, bar, onOpen, onNew, onPut }: NextStepProps) {
  const [error, setError] = useState<string | null>(null)
  const { other } = step
  const example =
    step.kind === 'ask'
      ? `Ask ${step.other.name} to tell you in one sentence what it is working on.`
      : null

  const title = example
    ? `${row.name} and ${step.other?.name} can write to each other`
    : 'Share a second session'
  const text = example
    ? `Ask ${row.name} in its terminal. For example:`
    : `${row.name} is shared. Agents can write to each other when at least two sessions are shared.`

  const action = example ? (
    onPut && row.terminalId ? (
      <Button
        kind={bar ? 'plain' : 'main'}
        onClick={() => {
          setError(null)
          void onPut(example).then(setError)
        }}
      >
        Put it in the terminal
      </Button>
    ) : null
  ) : other ? (
    <Button kind={bar ? 'plain' : 'main'} onClick={() => onOpen(other.id)}>
      Open {other.name}
    </Button>
  ) : (
    <Button kind={bar ? 'plain' : 'main'} icon="plus" onClick={onNew}>
      New session
    </Button>
  )
  const problem = error ? (
    <span className="approval-error" role="alert">
      {error}
    </span>
  ) : null
  const after = 'You press Enter yourself. The message and its answer then appear in the Messages tab.'

  if (bar) {
    return (
      <div className="share-bar">
        <span className="share-bar-text">
          <strong>{title}.</strong> {text}{' '}
          {example ? (
            <>
              <q className="next-step-quote">{example}</q> {after}
            </>
          ) : null}
        </span>
        {problem}
        {action}
      </div>
    )
  }
  return (
    <section className="empty-state" aria-labelledby="next-step-title">
      <h2 id="next-step-title" className="empty-state-title">
        {title}
      </h2>
      <p className="empty-state-text">{text}</p>
      {example ? <p className="next-step-example mono">{example}</p> : null}
      {action}
      {problem}
      {example ? <p className="empty-state-text">{after}</p> : null}
    </section>
  )
}
