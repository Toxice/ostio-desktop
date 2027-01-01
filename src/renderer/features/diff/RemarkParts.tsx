import { useEffect, useRef } from 'react'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { countRemarks, type Remark } from './remarks'

export function RemarkNote({
  remark,
  old,
  where,
  onRemove
}: {
  remark: Remark
  old: boolean
  /** Names the line, where the remark does not stand under it. */
  where?: boolean
  onRemove: () => void
}) {
  return (
    <div className="remark">
      <p dir="auto">
        {where ? <small className="mono">{`${remark.path}:${remark.line}`}</small> : null}
        {remark.text}
        {old ? <small>About an older version of this line</small> : null}
      </p>
      <Button
        kind="plain"
        icon="x"
        iconOnly
        aria-label="Remove remark"
        title="Remove remark"
        onClick={onRemove}
      />
    </div>
  )
}

export function RemarkForm({
  draft,
  onChange,
  onAdd,
  onCancel
}: {
  draft: Remark
  onChange: (text: string) => void
  onAdd: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => ref.current?.querySelector('textarea')?.focus(), [])
  return (
    <form
      ref={ref}
      className="remark"
      onSubmit={(e) => {
        e.preventDefault()
        if (draft.text.trim()) onAdd()
        else ref.current?.querySelector('textarea')?.focus()
      }}
    >
      <div className="remark-fields">
        <Field
          multiline
          rows={2}
          label={`Remark on ${draft.deleted ? 'removed ' : ''}line ${draft.line}`}
          value={draft.text}
          onChange={(e) => onChange(e.target.value)}
        />
        <div className="remark-buttons">
          <Button kind="main" type="submit">
            Add remark
          </Button>
          <Button kind="plain" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  )
}

export interface RemarkFootProps {
  count: number
  /** How many went out last, until the next remark. */
  sent: number
  name: string
  /** Without a terminal to write to, the remarks are copied. */
  copies: boolean
  copied: boolean
  busy: boolean
  sending: boolean
  error: string | null
  onSend: () => void
  onShow?: () => void
}

export function RemarkFoot(p: RemarkFootProps) {
  const waits = p.busy && !p.copies && p.count > 0
  const says = p.count
    ? `${countRemarks(p.count)}, not sent yet${waits ? `. ${p.name} is working. You can send when its turn ends.` : ''}`
    : p.sent
      ? `${countRemarks(p.sent)} sent to ${p.name} in one message`
      : 'Select a line to write a remark'
  return (
    <div className="remark-foot">
      <span role="status">{says}</span>
      {p.error ? (
        <span className="approval-error" role="alert">
          {p.error}
        </span>
      ) : null}
      {p.sent && !p.count && p.onShow ? (
        <Button kind="plain" onClick={p.onShow}>
          Show the message
        </Button>
      ) : (
        <Button
          kind="main"
          icon={p.copies ? 'copy' : 'send'}
          disabled={!p.count || p.sending || waits}
          onClick={p.onSend}
        >
          {p.copies
            ? p.copied
              ? 'Copied'
              : `Copy ${p.count ? countRemarks(p.count) : 'remarks'}`
            : p.count
              ? `Send ${countRemarks(p.count)} to ${p.name}`
              : `Send to ${p.name}`}
        </Button>
      )}
    </div>
  )
}
