import { cleanText } from '../../state/clean'
import { clock } from '../../state/time'
import type { Delivery, Group as GroupOf } from '../../state/groups'

const SAYS: Record<Exclude<Delivery, 'answered'>, string> = {
  waits: 'Waits for your Allow',
  delivered: 'Delivered, not read yet',
  read: 'Read. No reply yet',
  refused: 'You refused it. Nothing was delivered'
}

export interface GroupProps {
  from: string
  group: GroupOf
  onOpenTalk: (talkId: string) => void
  onOpenWaiting: (talkId: string) => void
}

export function Group({ from, group, onOpenTalk, onOpenWaiting }: GroupProps) {
  return (
    <div className="messages-list" role="region" aria-label="Messages" tabIndex={0}>
      <article className="message-row">
        <time className="message-time tabular-nums" dateTime={group.at}>
          {clock(group.at)}
        </time>
        <div className="message-content">
          <span className="message-sender">{from}</span>
          <p className="message-text" dir="auto">
            {cleanText(group.text)}
          </p>
          <ul className="group">
            {group.to.map((r) => (
              <li key={r.talkId}>
                <button
                  type="button"
                  className="group-row"
                  onClick={() => (r.state === 'waits' ? onOpenWaiting : onOpenTalk)(r.talkId)}
                >
                  <b className="group-name">{r.name}</b>{' '}
                  <span
                    className="group-state"
                    data-needs={r.state === 'waits' ? 'true' : undefined}
                    dir="auto"
                  >
                    {r.state === 'answered' ? cleanText(r.answer ?? '') : SAYS[r.state]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </article>
    </div>
  )
}
