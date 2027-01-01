import { memo, useCallback, useRef, type KeyboardEvent, type MouseEvent } from 'react'
import { Button } from '../../ui/Button'
import { rowsEqual, type Row } from '../../state/rows'
import type { Waiting } from '../../state/waiting'
import { NeedsYou } from './NeedsYou'
import { SessionRow } from './SessionRow'

export const MIN_SIDEBAR_WIDTH = 220
export const MAX_SIDEBAR_WIDTH = 360
const KEYBOARD_RESIZE_STEP = 12

export interface SessionListProps {
  rows: Row[]
  waiting: Waiting[]
  openSession: string | null
  activeWaitingId?: string | null
  orchestrator?: string | null
  width: number
  collapsed: boolean
  onSelectSession: (id: string) => void
  onSelectWaiting: (item: Waiting) => void
  onResize: (width: number) => void
  onNewSession: () => void
  onRowContextMenu?: (row: Row) => void
  onCloseSession?: (row: Row) => void
}

function clampWidth(width: number): number {
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.round(width)))
}

export const SessionList = memo(function SessionList({
  rows,
  waiting,
  openSession,
  activeWaitingId,
  orchestrator,
  width,
  collapsed,
  onSelectSession,
  onSelectWaiting,
  onResize,
  onNewSession,
  onRowContextMenu,
  onCloseSession
}: SessionListProps) {
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null)

  const handleMouseDown = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      event.preventDefault()
      dragStartRef.current = { x: event.clientX, startWidth: width }

      const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
        if (!dragStartRef.current) return
        const delta = moveEvent.clientX - dragStartRef.current.x
        onResize(clampWidth(dragStartRef.current.startWidth + delta))
      }

      const onMouseUp = () => {
        dragStartRef.current = null
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
      }

      window.addEventListener('mousemove', onMouseMove)
      window.addEventListener('mouseup', onMouseUp)
    },
    [onResize, width]
  )

  const handleResizeKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        onResize(clampWidth(width + KEYBOARD_RESIZE_STEP))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onResize(clampWidth(width - KEYBOARD_RESIZE_STEP))
      } else if (event.key === 'Home') {
        event.preventDefault()
        onResize(MIN_SIDEBAR_WIDTH)
      } else if (event.key === 'End') {
        event.preventDefault()
        onResize(MAX_SIDEBAR_WIDTH)
      }
    },
    [onResize, width]
  )

  if (collapsed) return null

  const localRows = rows.filter((r) => r.place === 'local')
  const friendRows = rows.filter((r) => r.place === 'friend')

  return (
    <aside className="rail" style={{ width: `${clampWidth(width)}px` }} aria-label="Sessions">
      <div className="rail-scroll">
        <NeedsYou
          items={waiting}
          activeWaitingId={activeWaitingId}
          onSelect={onSelectWaiting}
        />

        {localRows.length > 0 ? (
          <section className="rail-section" aria-label="This computer">
            <h3 className="rail-heading">This computer</h3>
            <ul className="rail-list">
              {localRows.map((row) => (
                <SessionRow
                  key={row.id}
                  row={row}
                  selected={row.id === openSession}
                  orchestrator={row.id === orchestrator}
                  onSelect={onSelectSession}
                  onContextMenu={onRowContextMenu}
                  onClose={onCloseSession}
                />
              ))}
            </ul>
          </section>
        ) : null}

        {friendRows.length > 0 ? (
          <section className="rail-section" aria-label="Friends">
            <h3 className="rail-heading">Friends</h3>
            <ul className="rail-list">
              {friendRows.map((row) => (
                <SessionRow
                  key={row.id}
                  row={row}
                  selected={row.id === openSession}
                  onSelect={onSelectSession}
                  onContextMenu={onRowContextMenu}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <div className="rail-footer">
        <Button kind="plain" icon="plus" onClick={onNewSession} className="rail-new-btn">
          <span>New session</span>
          <span className="shortcut-hint">Ctrl+N</span>
        </Button>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize session list"
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={clampWidth(width)}
        tabIndex={0}
        className="rail-resizer"
        onMouseDown={handleMouseDown}
        onKeyDown={handleResizeKeyDown}
      />
    </aside>
  )
}, (prev, next) => {
  return (
    prev.openSession === next.openSession &&
    prev.activeWaitingId === next.activeWaitingId &&
    prev.orchestrator === next.orchestrator &&
    prev.width === next.width &&
    prev.collapsed === next.collapsed &&
    prev.onSelectSession === next.onSelectSession &&
    prev.onSelectWaiting === next.onSelectWaiting &&
    prev.onResize === next.onResize &&
    prev.onNewSession === next.onNewSession &&
    rowsEqual(prev.rows, next.rows) &&
    prev.waiting.length === next.waiting.length &&
    prev.waiting.every((w, i) => w.id === next.waiting[i].id && w.at === next.waiting[i].at)
  )
})
