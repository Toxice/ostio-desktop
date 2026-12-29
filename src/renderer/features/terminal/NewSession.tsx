import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { computeWorktreePath, type AgentDefinition } from '../../../shared/agents'
import type { AgentLink, SetupResult, StartTerminalRequest } from '../../../shared/types'

export interface NewSessionProps {
  open: boolean
  agents: AgentDefinition[]
  /** Which agents are connected; asked for when the dialog opens. */
  links?: Promise<AgentLink[]> | null
  onConnect?: (id: string) => Promise<SetupResult>
  onCreate: (
    req: StartTerminalRequest
  ) => Promise<{ ok: true } | { ok: false; message: string; fix: string }>
  onPickFolder?: () => Promise<string | null>
  onClose: () => void
}

const needsConnecting = (link: AgentLink | undefined) =>
  link?.state === 'off' || link?.state === 'old'

export function NewSession({
  open,
  agents,
  links = null,
  onConnect,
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
  const [error, setError] = useState<{ message: string; fix: string; output?: string } | null>(null)
  const [loaded, setLoaded] = useState<AgentLink[] | null>(null)
  const [progress, setProgress] = useState('')
  const opening = useRef(0) // which opening of the dialog this is

  useEffect(() => {
    opening.current++
    setProgress('')
  }, [open])

  useEffect(() => {
    let current = true
    setLoaded(null)
    links?.then(
      (list) => current && setLoaded(list),
      () => current && setLoaded([])
    )
    return () => {
      current = false
    }
  }, [links])

  const agentName = agents.find((a) => a.id === agentId)?.name ?? ''
  const link = loaded?.find((l) => l.id === agentId)
  const ask = needsConnecting(link) && onConnect !== undefined
  const checking = links !== null && loaded === null && agentId !== 'terminal'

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

  const create = async (connectFirst: boolean) => {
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

    const mine = opening.current
    const dismissed = () => opening.current !== mine
    setSubmitting(true)
    setError(null)
    try {
      if (checking && links) {
        setProgress(`Checking ${agentName}...`)
        const found = (await links.catch(() => [])).find((l) => l.id === agentId)
        if (dismissed() || needsConnecting(found)) return // the dialog asks now
      } else if (connectFirst && onConnect) {
        setProgress('Connecting...')
        const res = await onConnect(agentId)
        if (dismissed()) return
        if (!res.ok) {
          setError(res)
          return
        }
        setLoaded((prev) => prev?.map((l) => (l.id === agentId ? res.agent : l)) ?? null)
      }
      setProgress('Creating...')
      const res = await onCreate({
        name: name.trim(),
        agentId,
        folder: folder.trim(),
        ...(useWorktree ? { worktree: { branch: branch.trim() } } : {})
      })
      if (dismissed()) return
      if (!res.ok) {
        setError(res)
        return
      }
      setName('')
      setBranch('')
      setUseWorktree(false)
      onClose()
    } finally {
      if (!dismissed()) {
        setSubmitting(false)
        setProgress('')
      }
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void create(ask)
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
            disabled={submitting}
            onChange={(e) => {
              setAgentId(e.target.value)
              setError(null)
            }}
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

        {ask && link ? (
          <div className="new-session-connect">
            <p>
              {link.state === 'old'
                ? `${link.name} needs an update of its Ostio plugin.`
                : `${link.name} is not connected to Ostio yet. Connecting adds a small plugin to it, so its sessions can exchange messages.`}
            </p>
            {link.problem ? <p>{link.problem}</p> : null}
            {link.note ? <p>{link.note}</p> : null}
            <details className="empty-state-details">
              <summary>What changes</summary>
              <pre>{`Writes the folder ${link.folder}\nRuns:\n${link.commands.join('\n')}`}</pre>
            </details>
          </div>
        ) : null}
        {link?.state === 'manual' ? (
          <p className="new-session-preview">{`Ostio cannot connect ${link.name} by itself yet.`}</p>
        ) : null}

        {error ? (
          <>
            <p className="approval-error" role="alert">
              {error.message}
              {error.fix ? ` ${error.fix}` : ''}
            </p>
            {error.output ? (
              <details className="empty-state-details">
                <summary>Details</summary>
                <pre>{error.output}</pre>
              </details>
            ) : null}
          </>
        ) : null}

        <div className="new-session-actions">
          <Button kind="plain" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          {ask ? (
            <Button kind="plain" disabled={submitting} onClick={() => void create(false)}>
              Create without connecting
            </Button>
          ) : null}
          <Button kind="main" type="submit" disabled={submitting}>
            {progress || (ask ? 'Connect and create' : 'Create session')}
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
    await onShare(`Share this session in Ostio as ${name}\r`)
    setSent(true)
  }

  return (
    <div className="share-bar">
      <span className="share-bar-text">
        This terminal is local to Ostio and not yet shared with other agents.
      </span>
      <Button kind="plain" icon="link" onClick={() => void handleClick()}>
        {sent ? 'Share command sent' : 'Share with other agents'}
      </Button>
    </div>
  )
}
