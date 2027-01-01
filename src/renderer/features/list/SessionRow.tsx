import { memo } from 'react'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import { StatusShape } from '../../ui/StatusShape'
import { folderBasename, type Row } from '../../state/rows'

export interface SessionRowProps {
  row: Row
  selected: boolean
  orchestrator?: boolean
  onSelect: (id: string) => void
  onContextMenu?: (row: Row) => void
  onClose?: (row: Row) => void
}

function stateWord(state: Row['state']): string {
  if (state === 'working') return 'Working'
  if (state === 'idle') return 'Idle'
  if (state === 'away') return 'Away'
  return 'Broken'
}

export const SessionRow = memo(function SessionRow({
  row,
  selected,
  orchestrator,
  onSelect,
  onContextMenu,
  onClose
}: SessionRowProps) {
  const folderLabel = folderBasename(row.folder)
  const srSummary = `${row.name}, ${row.agent}, ${orchestrator ? 'Orchestrator, ' : ''}${row.needsYou ? 'Needs you' : stateWord(row.state)}${
    row.unread > 0 ? `, ${row.unread} unread` : ''
  }`

  const closeLabel = `${row.terminalId ? 'Close' : 'Stop sharing'} ${row.name}`

  return (
    <li className="session-item">
      <button
        type="button"
        className="session-row"
        data-selected={selected ? 'true' : undefined}
        data-unread={row.unread > 0 ? 'true' : undefined}
        aria-current={selected ? 'true' : undefined}
        aria-label={srSummary}
        onClick={() => onSelect(row.id)}
        onContextMenu={(event) => {
          if (!onContextMenu) return
          event.preventDefault()
          onContextMenu(row)
        }}
      >
        <span className="session-row-top">
          <span className="session-row-name-wrap">
            <StatusShape state={row.state} />
            <span className="session-row-name" title={row.name}>
              {row.name}
            </span>
          </span>
          <span className="session-row-meta">
            <span className="session-row-agent" title={row.agent}>
              {orchestrator ? (
                <span className="lead-mark">
                  <Icon name="flag" size={12} />
                  Orchestrator
                </span>
              ) : (
                row.agent
              )}
            </span>
            {row.unread > 0 ? (
              <span className="session-row-unread tabular-nums">{row.unread}</span>
            ) : null}
          </span>
        </span>
        {folderLabel ? (
          <span className="session-row-folder" title={row.folder}>
            <bdi>{folderLabel}</bdi>
          </span>
        ) : null}
        <span
          className="session-row-line"
          data-needs={row.needsYou ? 'true' : undefined}
          data-broken={!row.needsYou && row.state === 'broken' ? 'true' : undefined}
          title={row.line}
        >
          {row.line}
        </span>
      </button>
      {onClose ? (
        <Button
          kind="plain"
          icon="x"
          iconOnly
          className="session-row-close"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={() => onClose(row)}
        />
      ) : null}
    </li>
  )
})
