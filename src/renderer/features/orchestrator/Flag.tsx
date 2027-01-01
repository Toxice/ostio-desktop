import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../../state/store'
import type { Row } from '../../state/rows'
import { Button } from '../../ui/Button'

/** The flag belongs to a running conversation: it goes with the session or its terminal. */
export function useFlagEnds(rows: Row[], known: boolean): void {
  const orchestrator = useStore((s) => s.orchestrator)
  const setOrchestrator = useStore((s) => s.setOrchestrator)
  const row = rows.find((r) => r.id === orchestrator)
  const ended = known && orchestrator !== null && (!row || !row.terminalId || Boolean(row.ended))
  useEffect(() => {
    if (ended) setOrchestrator(null, null)
  }, [ended, setOrchestrator])
}

export interface FlagButtonProps {
  row: Row
  /** Types the text, then Enter. Gives back what went wrong. */
  onType: (terminalId: string, text: string) => Promise<string | null>
  onShow: () => void
}

export function FlagButton({ row, onType, onShow }: FlagButtonProps) {
  const orchestrator = useStore((s) => s.orchestrator)
  const setOrchestrator = useStore((s) => s.setOrchestrator)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const has = orchestrator === row.id
  // Enter in the middle of a turn could answer a question of the agent
  const busy = !has && row.state === 'working'

  const select = async () => {
    setError(null)
    if (has) return setOrchestrator(null, { kind: 'removed', id: row.id })
    if (busy) return setOrchestrator(orchestrator, { kind: 'busy', id: row.id })
    setPending(true)
    const problem = await onType(row.terminalId!, '/orchestrate')
    setPending(false)
    if (problem) return setError(problem)
    setOrchestrator(row.id, orchestrator ? { kind: 'moved', id: row.id, old: orchestrator } : null)
    onShow()
  }

  return (
    <>
      {error ? (
        <span className="approval-error" role="alert">
          {error}
        </span>
      ) : null}
      <Button
        kind="plain"
        icon="flag"
        className="flag-button"
        aria-pressed={has}
        aria-disabled={busy ? 'true' : undefined}
        disabled={pending}
        onClick={() => void select()}
      >
        {has ? 'Orchestrator' : 'Make orchestrator'}
      </Button>
    </>
  )
}

export interface FlagNotesProps {
  row: Row
  rows: Row[]
  inTerminal: boolean
  onOpen: (row: Row) => void
}

/** At most one line about the flag, for the open session. */
export function FlagNotes({ row, rows, inTerminal, onOpen }: FlagNotesProps) {
  const orchestrator = useStore((s) => s.orchestrator)
  const note = useStore((s) => s.flagNote)
  const setOrchestrator = useStore((s) => s.setOrchestrator)
  const hide = (
    <Button kind="plain" onClick={() => setOrchestrator(orchestrator, null)}>
      Hide
    </Button>
  )
  const line = (title: string, text: string, buttons?: ReactNode) => (
    <div className="note-bar">
      <p role="status">
        <strong>{title}</strong> {text}
      </p>
      {buttons}
    </div>
  )

  if (note?.id === row.id) {
    if (note.kind === 'busy' && row.state === 'working') {
      return line(
        `${row.name} is in the middle of its work.`,
        'You can make it the orchestrator when its turn ends.'
      )
    }
    if (note.kind === 'removed') {
      return line(
        `${row.name} has no flag any more.`,
        'It may still act as orchestrator. Start a new conversation in it to end that.',
        hide
      )
    }
    const old = note.kind === 'moved' ? rows.find((r) => r.id === note.old) : undefined
    if (old) {
      return line(
        `${row.name} is the orchestrator now.`,
        `${old.name} may still act as one. Start a new conversation in it to end that.`,
        <>
          <Button kind="plain" onClick={() => onOpen(old)}>{`Open ${old.name}`}</Button>
          {hide}
        </>
      )
    }
  }
  if (orchestrator !== row.id) return null
  if (row.agent === 'Antigravity') {
    return line(
      'Antigravity does not wake up for a message.',
      'It sees the replies only when you write to it again.'
    )
  }
  return inTerminal
    ? line('This is the orchestrator.', 'Type your task here. It shows you a plan before it writes to the other sessions.')
    : null
}
