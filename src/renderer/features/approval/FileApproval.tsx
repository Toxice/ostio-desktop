import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Button } from '../../ui/Button'
import { cleanText } from '../../state/clean'
import type { PendingSend, SendChoice, StorageProfile } from '../../../shared/types'

export interface FileApprovalProps {
  send: PendingSend
  storage: StorageProfile[]
  headingRef?: RefObject<HTMLHeadingElement | null>
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function FileApproval({ send, storage, headingRef }: FileApprovalProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)
  const inFlightRef = useRef(false)

  useEffect(() => {
    inFlightRef.current = false
    setPending(false)
    setError(null)
  }, [send.id])

  const choose = useCallback(
    async (choice: SendChoice) => {
      if (inFlightRef.current || pending) return
      inFlightRef.current = true
      setPending(true)
      setError(null)
      try {
        const res = await window.ostio?.chooseFiles(send.id, choice)
        if (res && !res.ok) {
          inFlightRef.current = false
          setPending(false)
          setError({ message: res.message, fix: res.fix })
        }
      } catch (err) {
        inFlightRef.current = false
        setPending(false)
        setError({
          message: err instanceof Error ? err.message : 'Could not send file choice.',
          fix: 'Check that the Ostio hub is running and try again.'
        })
      }
    },
    [pending, send.id]
  )

  const count = send.files.length
  const heading =
    count === 1
      ? `${send.from} wants to send 1 file`
      : `${send.from} wants to send ${count} files`

  const warnings = send.files
    .map((f) => f.warning)
    .filter((w): w is string => Boolean(w && w.trim().length > 0))

  return (
    <div className="approval-body">
      <h2 ref={headingRef} tabIndex={-1} className="approval-heading">
        {heading}
      </h2>

      <div className="approval-scroll">
        {send.text ? (
          <p className="approval-message-text" dir="auto">
            {cleanText(send.text)}
          </p>
        ) : null}
        <ul className="approval-file-list">
          {send.files.map((file) => (
            <li key={`${file.name}:${file.sha256}`} className="approval-file-item">
              {/* Left to right, so the real extension always comes last. */}
              <bdi dir="ltr" className="mono">
                {cleanText(file.name)}
              </bdi>
              <span className="approval-file-size tabular-nums">{formatSize(file.size)}</span>
            </li>
          ))}
        </ul>
      </div>

      {warnings.length > 0 ? (
        <div className="approval-warnings" role="note">
          {warnings.map((w, idx) => (
            <p key={idx} className="approval-warning">
              {cleanText(w)}
            </p>
          ))}
        </div>
      ) : null}

      <div className="approval-actions">
        <Button
          kind="needs"
          disabled={!send.can_native || pending}
          onClick={() => void choose({ mode: 'native' })}
        >
          Send directly
        </Button>

        {storage.map((profile) => (
          <Button
            key={profile.name}
            kind="plain"
            disabled={pending}
            onClick={() =>
              void choose({
                mode: profile.kind === 's3' ? 's3' : 'github',
                profile: profile.name
              })
            }
          >
            Send via {profile.name}
          </Button>
        ))}

        <Button
          kind="plain"
          disabled={pending}
          onClick={() => void choose({ mode: 'cancel' })}
        >
          Cancel
        </Button>

        {error ? (
          <span className="approval-error" role="alert">
            {error.message}
            {error.fix ? ` ${error.fix}` : ''}
          </span>
        ) : null}
      </div>
    </div>
  )
}
