import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { computeWorktreePath, type AgentDefinition } from '../../../shared/agents'
import type { StartTerminalRequest } from '../../../shared/types'

export interface NewSessionProps {
  open: boolean
  agents: AgentDefinition[]
  onCreate: (
    req: StartTerminalRequest
  ) => Promise<{ ok: true } | { ok: false; message: string; fix: string }>
  onPickFolder?: () => Promise<string | null>
  onClose: () => void
}

export function NewSession({
  open,
  agents,
  onCreate,
  onPickFolder,
  onClose
}: NewSessionProps) {
  const agentSelectId = useId()
  const [agentId, setAgentId] = useState(agents[0]?.id ?? 'terminal')
  const [folder, setFolder] = useState('')
  const [name, setName] = useState('')
  const [useWorktree, setUseWorktree] = useState(false)
  const [branch, setBranch] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ message: string; fix: string } | null>(null)

  useEffect(() => {
    if (open) {
      setAgentId((prev) => (agents.some((a) => a.id === prev) ? prev : agents[0]?.id ?? 'terminal'))
      setError(null)
      setSubmitting(false)
    }
  }, [agents, open])

  const worktreePreview = useMemo(
    () => (useWorktree ? computeWorktreePath(folder, branch) : ''),
    [branch, folder, useWorktree]
  )

  const handleBrowse = async () => {
    if (!onPickFolder) return
    const picked = await onPickFolder()
    if (picked) {
      setFolder(picked)
      if (!name.trim()) {
        const parts = picked.replace(/[\\/]+$/, '').split(/[\\/]/)
        const base = parts[parts.length - 1]
        if (base) setName(base)
      }
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
    if (!folder.trim()) {
      setError({ message: 'Choose a folder first.', fix: 'Enter a folder path or select Browse.' })
      return
    }
    if (!name.trim()) {
      setError({ message: 'Enter a session name.', fix: '' })
      return
    }
    if (useWorktree && !branch.trim()) {
      setError({ message: 'Enter a branch name for the new worktree.', fix: '' })
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const res = await onCreate({
        name: name.trim(),
        agentId,
        folder: folder.trim(),
        ...(useWorktree ? { worktree: { branch: branch.trim() } } : {})
      })
      if (!res.ok) {
        setError({ message: res.message, fix: res.fix })
        return
      }
      setName('')
      setBranch('')
      setUseWorktree(false)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} title="New session" onClose={onClose}>
      <form className="new-session-form" onSubmit={(e) => void handleSubmit(e)}>
        <div className="ui-field">
          <label className="ui-field-label" htmlFor={agentSelectId}>
            Agent
          </label>
          <select
            id={agentSelectId}
            className="ui-field-input"
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
          >
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </div>

        <div className="new-session-folder-row">
          <Field
            label="Folder"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="C:\path\to\project"
            className="new-session-folder-field"
          />
          {onPickFolder ? (
            <Button kind="plain" onClick={() => void handleBrowse()}>
              Browse
            </Button>
          ) : null}
        </div>

        <Field
          label="Session name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="api_work"
        />

        <label className="approval-checkbox-row">
          <input
            type="checkbox"
            checked={useWorktree}
            onChange={(e) => setUseWorktree(e.target.checked)}
          />
          <span>Create a new worktree</span>
        </label>

        {useWorktree ? (
          <div className="new-session-worktree">
            <Field
              label="Branch name"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="feat/new-branch"
            />
            {worktreePreview ? (
              <p className="new-session-preview">
                Worktree folder: <span className="mono">{worktreePreview}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p className="approval-error" role="alert">
            {error.message}
            {error.fix ? ` ${error.fix}` : ''}
          </p>
        ) : null}

        <div className="new-session-actions">
          <Button kind="plain" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button kind="main" type="submit" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create session'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export interface ShareTerminalBarProps {
  name: string
  onShare: (commandText: string) => Promise<void> | void
}

export function ShareTerminalBar({ name, onShare }: ShareTerminalBarProps) {
  const [sent, setSent] = useState(false)

  const handleClick = async () => {
    await onShare(`Share this session in Actum as ${name}\r`)
    setSent(true)
  }

  return (
    <div className="share-bar">
      <span className="share-bar-text">
        This terminal is local to Actum Desktop and not yet shared with other agents.
      </span>
      <Button kind="plain" icon="link" onClick={() => void handleClick()}>
        {sent ? 'Share command sent' : 'Share with other agents'}
      </Button>
    </div>
  )
}
