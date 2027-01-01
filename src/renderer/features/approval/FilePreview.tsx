import { useEffect, useState } from 'react'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { cleanText } from '../../state/clean'
import type { FileRef, PreviewResult } from '../../../shared/types'

/** The name of an attached file. Selecting it shows the text of the file. */
export function FilePreview({ messageId, file }: { messageId: string; file: FileRef }) {
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<PreviewResult | null>(null)
  const name = cleanText(file.name)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    let current = true
    setResult(null)
    const failed: PreviewResult = { ok: false, message: 'This file could not be read.', fix: '' }
    Promise.resolve(window.ostio?.previewAttachment(messageId, file.id))
      .then((res) => current && setResult(res ?? failed))
      .catch(() => current && setResult(failed))
    return () => {
      current = false
    }
  }, [open, messageId, file.id])

  return (
    <>
      <button type="button" className="file-open mono" onClick={() => setOpen(true)}>
        {/* Left to right, so the real extension always comes last. */}
        <bdi dir="ltr">{name}</bdi>
      </button>
      <Dialog open={open} title={name} onClose={close}>
        {!result ? (
          <p className="dialog-text">Reading the file...</p>
        ) : result.ok ? (
          <>
            {result.cut ? <p className="dialog-text">Only the first 256 KB are shown.</p> : null}
            <pre className="file-text" tabIndex={0} aria-label="Text of the file">
              {cleanText(result.text)}
            </pre>
          </>
        ) : (
          <p className="dialog-text" role="alert">
            {`${result.message} ${result.fix}`.trim()}
          </p>
        )}
        <div className="new-session-actions">
          <Button kind="plain" onClick={close}>
            Close
          </Button>
        </div>
      </Dialog>
    </>
  )
}
