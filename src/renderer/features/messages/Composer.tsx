import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '../../ui/Button'
import { useStore } from '../../state/store'
import type { Talk } from '../../../shared/types'

export type ComposerTarget =
  | { kind: 'talk'; talk: Talk }
  | { kind: 'terminal'; terminalId: string; name: string }
  | { kind: 'copy' }

type InsertListener = (text: string) => void
type FocusListener = () => void

const insertListeners = new Set<InsertListener>()
const focusListeners = new Set<FocusListener>()

export function insertIntoComposer(text: string): void {
  for (const listener of insertListeners) {
    listener(text)
  }
}

export function focusActiveComposer(): void {
  for (const listener of focusListeners) {
    listener()
  }
}

export interface ComposerProps {
  draftKey: string
  target: ComposerTarget
  onSendTerminal?: (terminalId: string, text: string) => Promise<{ ok: boolean; message?: string; fix?: string }>
}

export function Composer({ draftKey, target, onSendTerminal }: ComposerProps) {
  const [text, setText] = useState(() => useStore.getState().drafts[draftKey] ?? '')
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const prevKeyRef = useRef(draftKey)

  useEffect(() => {
    if (prevKeyRef.current !== draftKey) {
      prevKeyRef.current = draftKey
      setText(useStore.getState().drafts[draftKey] ?? '')
      setError(null)
      setCopied(false)
    }
  }, [draftKey])

  const updateText = useCallback(
    (next: string) => {
      setText(next)
      if (next.length === 0) {
        useStore.getState().clearDraft(draftKey)
      } else {
        useStore.getState().setDraft(draftKey, next)
      }
    },
    [draftKey]
  )

  useEffect(() => {
    const onInsert: InsertListener = (snippet) => {
      const current = useStore.getState().drafts[draftKey] ?? ''
      const next = current.length > 0 ? `${current}\n${snippet}` : snippet
      updateText(next)
      textareaRef.current?.focus()
    }
    const onFocus: FocusListener = () => {
      textareaRef.current?.focus()
    }
    insertListeners.add(onInsert)
    focusListeners.add(onFocus)
    return () => {
      insertListeners.delete(onInsert)
      focusListeners.delete(onFocus)
    }
  }, [draftKey, updateText])

  // Auto-grow from 1 line (30px) up to 5 lines
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const maxHeight = 112
    const nextHeight = Math.min(maxHeight, Math.max(30, el.scrollHeight))
    el.style.height = `${nextHeight}px`
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [text])

  const handleSubmit = useCallback(async () => {
    const trimmed = text.trim()
    if (!trimmed || sending) return

    if (target.kind === 'copy') {
      try {
        await navigator.clipboard?.writeText(trimmed)
        setCopied(true)
        setError(null)
        setTimeout(() => setCopied(false), 1500)
      } catch {
        setError({
          message: 'Could not copy to clipboard.',
          fix: 'Select the text and press Ctrl+C.'
        })
      }
      return
    }

    setSending(true)
    setError(null)
    try {
      if (target.kind === 'talk') {
        const res = await window.ostio?.write(target.talk.id, trimmed)
        if (res && !res.ok) {
          setError({ message: res.message, fix: res.fix })
          return
        }
        updateText('')
      } else if (target.kind === 'terminal' && onSendTerminal) {
        const res = await onSendTerminal(target.terminalId, trimmed)
        if (!res.ok) {
          setError({
            message: res.message ?? 'Could not write to terminal.',
            fix: res.fix ?? ''
          })
          return
        }
        updateText('')
      }
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not send message.',
        fix: 'Check that the Ostio hub is running and try again.'
      })
    } finally {
      setSending(false)
    }
  }, [onSendTerminal, sending, target, text, updateText])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void handleSubmit()
    }
  }

  const placeholder =
    target.kind === 'talk'
      ? 'Message both agents'
      : target.kind === 'terminal'
        ? `Message ${target.name}`
        : 'Write a message to copy'

  return (
    <div className="composer">
      <div className="composer-row">
        <textarea
          ref={textareaRef}
          rows={1}
          className="composer-input"
          aria-label={placeholder}
          placeholder={placeholder}
          value={text}
          onChange={(e) => updateText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        {target.kind === 'copy' ? (
          <Button
            kind="plain"
            icon="copy"
            disabled={text.trim().length === 0}
            onClick={() => void handleSubmit()}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        ) : (
          <Button
            kind="main"
            icon="send"
            disabled={sending || text.trim().length === 0}
            onClick={() => void handleSubmit()}
          >
            Send
          </Button>
        )}
      </div>
      {error ? (
        <div className="composer-error" role="alert">
          {error.message}
          {error.fix ? ` ${error.fix}` : ''}
        </div>
      ) : null}
    </div>
  )
}
