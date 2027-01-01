import { useEffect, useMemo, useRef, useState } from 'react'
import { cleanText } from '../../state/clean'
import { MAX_RESULTS, searchMessages } from '../../state/search'
import { when } from '../../state/time'
import { Button } from '../../ui/Button'
import { Icon } from '../../ui/Icon'
import type { Talk } from '../../../shared/types'

/** The part of the text around the first place where it was found. */
function Excerpt({ text, query }: { text: string; query: string }) {
  const clean = cleanText(text)
  const lower = clean.toLowerCase()
  const at = lower.indexOf(query.trim().toLowerCase())
  // A few letters change their length in lower case; then the place is not certain
  if (at < 0 || lower.length !== clean.length) return <p dir="auto">{clean.slice(0, 280)}</p>
  const end = at + query.trim().length
  const from = at > 80 ? at - 60 : 0
  const to = end + 200
  return (
    <p dir="auto">
      {from > 0 ? '...' : ''}
      {clean.slice(from, at)}
      <mark>{clean.slice(at, end)}</mark>
      {clean.slice(end, to)}
      {to < clean.length ? '...' : ''}
    </p>
  )
}

export interface SearchProps {
  talks: Talk[]
  onOpen: (talkId: string, messageId: string) => void
  onClose: () => void
}

export function Search({ talks, onOpen, onClose }: SearchProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => inputRef.current?.focus(), [])
  const results = useMemo(() => searchMessages(talks, query), [query, talks])
  const count =
    results.length === MAX_RESULTS
      ? `The latest ${MAX_RESULTS} messages`
      : results.length === 1
        ? '1 message'
        : `${results.length} messages`

  return (
    <div
      className="messages-pane"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="talkbar">
        <div className="jump-input-wrap search-field">
          <Icon name="search" />
          <input
            ref={inputRef}
            className="jump-input"
            aria-label="Search all messages"
            placeholder="Search what your agents wrote"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button kind="plain" onClick={onClose}>
          Back to the messages
        </Button>
      </div>
      <div className="search-count" role="status">
        {query.trim() ? `${count}, newest first` : ''}
      </div>
      {results.length > 0 ? (
        <ul className="search-results">
          {results.map(({ talkId, message, to }) => (
            <li key={`${talkId}:${message.id}`}>
              <button
                type="button"
                className="search-result"
                onClick={() => onOpen(talkId, message.id)}
              >
                <span className="search-result-who">
                  <span>{`${message.from || 'You'} to ${to}`}</span>
                  <time dateTime={message.at}>{when(message.at)}</time>
                </span>
                <Excerpt text={message.text} query={query} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="messages-empty">
          {query.trim()
            ? 'No message contains this text. Messages are kept for 7 days.'
            : 'Type a word to search all conversations.'}
        </div>
      )}
    </div>
  )
}
