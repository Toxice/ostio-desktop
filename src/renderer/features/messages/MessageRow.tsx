import { memo } from 'react'
import { cleanText } from '../../state/clean'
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
        <p className="message-text" dir="auto">
          {cleanText(message.text)}
        </p>
        {message.attachments && message.attachments.length > 0 ? (
          <ul className="message-attachments">
            {message.attachments.map((att) => (
              <li key={att.id || att.name} className="message-attachment">
                <Icon name="file" />
                <bdi dir="ltr" className="mono">
                  {cleanText(att.name)}
                </bdi>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  )
})
