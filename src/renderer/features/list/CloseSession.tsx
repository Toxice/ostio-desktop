import { useEffect, useRef, useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import type { Row } from '../../state/rows'
import type { ActionResult, CloseTarget, TerminalInfo } from '../../../shared/types'

/** remove: it has ended and nobody shares it, so there is nothing to ask. */
export type CloseKind = 'close' | 'remove' | 'unshare'

const isShared = (row: Row) => !row.id.startsWith('term:')
const isRunning = (row: Row, terminals: TerminalInfo[]) =>
  terminals.some((t) => t.id === row.terminalId && t.state === 'running')

export function closeKind(row: Row, terminals: TerminalInfo[]): CloseKind | null {
  if (row.place !== 'local') return null
  if (!row.terminalId) return 'unshare'
  return isRunning(row, terminals) || isShared(row) ? 'close' : 'remove'
}

export const closeLabel = (kind: CloseKind) => (kind === 'unshare' ? 'Stop sharing' : 'Close session')

export function closeTarget(row: Row): CloseTarget {
  return {
    ...(row.terminalId ? { terminalId: row.terminalId } : {}),
    ...(isShared(row) ? { sessionId: row.id } : {})
  }
}

export interface CloseSessionProps {
  row: Row | null
  terminals: TerminalInfo[]
  onConfirm: (target: CloseTarget) => Promise<ActionResult>
  onDone: () => void
}

/** Each question is a component of its own, so what one of them still waits for cannot reach the next. */
export function CloseSession(props: CloseSessionProps) {
  const kind = props.row ? closeKind(props.row, props.terminals) : null
  return props.row && kind ? <Question {...props} row={props.row} kind={kind} /> : null
}

function Question({
  row,
  kind,
  terminals,
  onConfirm,
  onDone
}: CloseSessionProps & { row: Row; kind: CloseKind }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)
  const inFlightRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const lines: string[] = []
  if (kind === 'unshare') {
    lines.push(`${row.agent} keeps running in its own terminal. Its conversations in Ostio are deleted.`)
  } else {
    if (isRunning(row, terminals)) {
      const what = row.agent === 'Plain terminal' ? 'the terminal' : row.agent
      lines.push(`This stops ${what}. Anything it has not finished is lost.`)
    }
    if (isShared(row)) lines.push('Its conversations in Ostio are deleted.')
    lines.push('Files in the folder stay as they are.')
  }

  const handleConfirm = async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setPending(true)
    setError(null)
    try {
      const res = await onConfirm(closeTarget(row))
      if (!mountedRef.current) return // dismissed meanwhile
      if (res.ok) onDone()
      else setError(res)
    } finally {
      inFlightRef.current = false
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      title={kind === 'unshare' ? `Stop sharing ${row.name}?` : `Close ${row.name}?`}
      onClose={onDone}
    >
      {lines.map((line) => (
        <p key={line} className="dialog-text">
          {line}
        </p>
      ))}
      {error ? (
        <p className="approval-error" role="alert">
          {error.message}
          {error.fix ? ` ${error.fix}` : ''}
        </p>
      ) : null}
      <div className="new-session-actions">
        <Button kind="plain" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button kind="danger" disabled={pending} onClick={() => void handleConfirm()}>
          {closeLabel(kind)}
        </Button>
      </div>
    </Dialog>
  )
}
