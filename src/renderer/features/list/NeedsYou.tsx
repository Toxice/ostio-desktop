import { cleanText } from '../../state/clean'
import type { Waiting } from '../../state/waiting'

export interface NeedsYouProps {
  items: Waiting[]
  activeWaitingId?: string | null
  onSelect: (item: Waiting) => void
}

function summarize(item: Waiting): { who: string; what: string } {
  if (item.kind === 'message') {
    const sender = item.messages[0]?.from || item.talk.a
    return { who: sender, what: 'message to allow' }
  }
  if (item.kind === 'files') {
    const n = item.send.files.length
    return {
      who: item.send.from,
      what: n === 1 ? '1 file to send' : `${n} files to send`
    }
  }
  return {
    who: cleanText(item.request.name || item.request.said_name),
    what: 'wants to connect'
  }
}

export function NeedsYou({ items, activeWaitingId, onSelect }: NeedsYouProps) {
  if (items.length === 0) return null

  return (
    <section className="rail-section" aria-label="Needs you">
      <h3 className="rail-heading">Needs you</h3>
      <ul className="rail-list">
        {items.map((item) => {
          const { who, what } = summarize(item)
          const selected = activeWaitingId === item.id
          return (
            <li key={item.id}>
              <button
                type="button"
                className="needs-row"
                data-selected={selected ? 'true' : undefined}
                onClick={() => onSelect(item)}
              >
                <span className="needs-row-who" title={who}>
                  <bdi>{who}</bdi>
                </span>
                <span className="needs-row-what" title={what}>
                  {what}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
