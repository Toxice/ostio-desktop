import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Icon } from '../../ui/Icon'

export interface JumpEntry {
  id: string
  kind: 'session' | 'command'
  label: string
  detail?: string
  onSelect: () => void
}

export interface JumpProps {
  open: boolean
  entries: JumpEntry[]
  onClose: () => void
}

export function Jump({ open, entries, onClose }: JumpProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const listId = useId()

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return entries
    return entries.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        (entry.detail && entry.detail.toLowerCase().includes(q))
    )
  }, [entries, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const runSelection = (entry: JumpEntry | undefined) => {
    if (!entry) return
    entry.onSelect()
    onClose()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length)
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      runSelection(filtered[activeIndex])
    }
  }

  const activeEntry = filtered[activeIndex]

  return (
    <Dialog open={open} title="Jump" onClose={onClose}>
      <div className="jump-body">
        <div className="jump-input-wrap">
          <Icon name="search" />
          <input
            type="text"
            role="combobox"
            aria-label="Jump to session or command"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeEntry ? `${listId}-${activeEntry.id}` : undefined}
            className="jump-input"
            placeholder="Search sessions and commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>

        <ul id={listId} role="listbox" aria-label="Results" className="jump-list">
          {filtered.length === 0 ? (
            <li className="jump-empty">No matching sessions or commands.</li>
          ) : (
            filtered.map((entry, idx) => {
              const selected = idx === activeIndex
              return (
                <li
                  key={entry.id}
                  id={`${listId}-${entry.id}`}
                  role="option"
                  aria-selected={selected}
                  className="jump-item"
                  data-selected={selected ? 'true' : undefined}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runSelection(entry)}
                >
                  <span className="jump-item-label">{entry.label}</span>
                  {entry.detail ? <span className="jump-item-detail">{entry.detail}</span> : null}
                </li>
              )
            })
          )}
        </ul>
      </div>
    </Dialog>
  )
}
