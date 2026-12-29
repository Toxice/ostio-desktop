import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from './Button'

export interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

export function Dialog({ open, title, onClose, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const el = dialogRef.current

    if (open) {
      if (!el) return
      if (document.activeElement instanceof HTMLElement && !el.contains(document.activeElement)) {
        openerRef.current = document.activeElement
      }
      if (!el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal()
        } else {
          el.setAttribute('open', '')
        }
      }
      const firstFocusable = el.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      ;(firstFocusable ?? el).focus()
    } else {
      if (el && el.open) {
        if (typeof el.close === 'function') {
          el.close()
        } else {
          el.removeAttribute('open')
        }
      }
      if (openerRef.current && document.contains(openerRef.current)) {
        openerRef.current.focus()
        openerRef.current = null
      }
    }
  }, [open])

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    const handleCancel = (event: Event) => {
      event.preventDefault()
      onClose()
    }
    el.addEventListener('cancel', handleCancel)
    return () => el.removeEventListener('cancel', handleCancel)
  }, [onClose])

  if (!open) return null

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key === 'Tab') {
      const el = dialogRef.current
      if (!el) return
      const focusables = Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="ui-dialog"
      aria-labelledby={titleId}
      aria-modal="true"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <div className="ui-dialog-header">
        <h2 id={titleId} className="ui-dialog-title">
          {title}
        </h2>
        <Button kind="plain" icon="x" iconOnly aria-label="Close" title="Close" onClick={onClose} />
      </div>
      <div className="ui-dialog-body">{children}</div>
    </dialog>
  )
}
