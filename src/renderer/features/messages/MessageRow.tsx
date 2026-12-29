import { memo } from 'react'
import { readable } from '../../state/english'
import { Icon } from '../../ui/Icon'
import type { Message } from '../../../shared/types'

export interface MessageRowProps {
  message: Message
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export const MessageRow = memo(function MessageRow({ message }: MessageRowProps) {
  const check = readable(message.text)
  const sender = message.from || 'You'
  const time = formatTime(message.at)

  return (
    <article className="message-row">
      <time className="message-time tabular-nums" dateTime={message.at}>
        {time}
      </time>
      <div className="message-content">
        <div className="message-sender-row">
          <span className="message-sender">{sender}</span>
          {message.person ? (
            <span className="message-person-tag">Written by a person</span>
          ) : null}
        </div>
        <p className={check.ok ? 'message-text' : 'message-notice'}>{check.text}</p>
        {message.attachments && message.attachments.length > 0 ? (
          <ul className="message-attachments">
            {message.attachments.map((att) => (
              <li key={att.id || att.name} className="message-attachment">
                <Icon name="file" />
                <span className="mono">{att.name}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  )
})
