import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Button } from '../../ui/Button'
import { Field } from '../../ui/Field'
import { AGENTS, computeWorktreePath, type AgentDefinition } from '../../../shared/agents'
import { hubName } from '../../../shared/hub-name'
import type { AgentLink, SetupResult, StartTerminalRequest } from '../../../shared/types'

export interface NewSessionProps {
  open: boolean
  agents: AgentDefinition[]
  /** What the fields hold when the dialog opens. */
  preset?: { name: string; agentId: string } | null
  /** The folders in which sessions work now. */
  busyFolders?: Array<{ folder: string; name: string }>
  /** Only a Git folder can have a worktree. */
  isGitFolder?: (folder: string) => Promise<boolean>
  /** Which agents are connected; asked for when the dialog opens. */
  links?: Promise<AgentLink[]> | null
  onConnect?: (id: string) => Promise<SetupResult>
  onCreate: (
    req: StartTerminalRequest
  ) => Promise<{ ok: true } | { ok: false; message: string; fix: string }>
  onPickFolder?: () => Promise<string | null>
  /** Looks for agents again, and gives `agents` and `links` anew. */
  onLookAgain?: () => Promise<AgentDefinition[]>
  onClose: () => void
}

const needsConnecting = (link: AgentLink | undefined) =>
  link?.state === 'off' || link?.state === 'old'

const NO_FOLDERS: Array<{ folder: string; name: string }> = []

/** Windows does not tell capital letters and kinds of slashes apart. */
function folderKey(folder: string): string {
  const path = folder.trim().replace(/[\\/]+$/, '')
  return /^([a-z]:|\\\\)/i.test(path) ? path.replaceAll('/', '\\').toLowerCase() : path
}

const branchFor = (name: string) =>
  `feat/${name.trim().replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '') || 'new-branch'}`

export function NewSession({
  open,
  agents,
  preset = null,
  busyFolders = NO_FOLDERS,
  isGitFolder,
  links = null,
  onConnect,
  onCreate,
  onPickFolder,
  onLookAgain,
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

  useEffect(() => {
    if (!open || !preset) return
    setName(preset.name)
    setAgentId(preset.agentId)
    setFolder('')
  }, [open, preset])

  const worktreePreview = useMemo(
    () => (useWorktree ? computeWorktreePath(folder, branch) : ''),
    [branch, folder, useWorktree]
  )

  const here = busyFolders.filter((b) => folder.trim() && folderKey(b.folder) === folderKey(folder))
  const busyFolder = open ? here[0]?.folder : undefined
  const [gitFolder, setGitFolder] = useState<string | null>(null)
  const [focusBranch, setFocusBranch] = useState(false)
  useEffect(() => {
    if (!busyFolder || !isGitFolder) return
    let current = true
    isGitFolder(busyFolder).then(
      (yes) => current && setGitFolder(yes ? busyFolder : null),
      () => current && setGitFolder(null)
    )
    return () => {
      current = false
    }
  }, [busyFolder, isGitFolder])
  const offerWorktree = busyFolder !== undefined && gitFolder === busyFolder && !useWorktree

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

        {link?.state === 'manual' ? (
          <p className="look-help" role="status">
            {`Ostio can start ${link.name}, but cannot connect it by itself yet. Its sessions cannot exchange messages with other agents until you connect it by hand.`}
          </p>
        ) : null}

        {onLookAgain ? (
          <MissingAgent
            key={String(open)}
            found={agents}
            disabled={submitting}
            onLookAgain={onLookAgain}
            onFound={(agent) => {
              setAgentId(agent.id)
              setError(null)
            }}
          />
        ) : null}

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

        {offerWorktree ? (
          <div className="same-folder">
            <p role="status">
              {`${here.map((b) => b.name).join(' and ')} already ${here.length > 1 ? 'work' : 'works'} in this folder. A new worktree gives this session its own copy of the files.`}
            </p>
            <Button
              kind="plain"
              disabled={submitting}
              onClick={() => {
                setUseWorktree(true)
                setBranch((prev) => prev || branchFor(name))
                setFocusBranch(true)
              }}
            >
              Use a new worktree
            </Button>
          </div>
        ) : null}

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
            onChange={(e) => {
              setFocusBranch(false)
              setUseWorktree(e.target.checked)
            }}
          />
          <span>Create a new worktree</span>
        </label>

        {useWorktree ? (
          <div className="new-session-worktree">
            <Field
              label="Branch name"
              autoFocus={focusBranch}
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

interface MissingAgentProps {
  found: AgentDefinition[]
  disabled: boolean
  onLookAgain: () => Promise<AgentDefinition[]>
  onFound: (agent: AgentDefinition) => void
}

function MissingAgent({ found, disabled, onLookAgain, onFound }: MissingAgentProps) {
  const [shown, setShown] = useState(false)
  const [looking, setLooking] = useState(false)
  const [result, setResult] = useState('')
  const isFound = (id: string) => found.some((a) => a.id === id)

  if (!shown) {
    return (
      <Button
        kind="plain"
        className="look-toggle"
        disabled={disabled}
        onClick={() => setShown(true)}
      >
        My agent is not here
      </Button>
    )
  }

  const look = async () => {
    setLooking(true)
    setResult('')
    try {
      const added = (await onLookAgain()).filter((a) => !isFound(a.id))
      setResult(
        added.length > 0
          ? `Found ${added.map((a) => a.name).join(' and ')}. You can choose it now.`
          : 'Nothing new was found.'
      )
      if (added.length > 0) onFound(added[0])
    } catch {
      setResult('Could not look for agents. Try again.')
    } finally {
      setLooking(false)
    }
  }

  return (
    <section className="new-session-connect" aria-labelledby="look-title">
      <h3 id="look-title" className="ui-field-label look-title">
        Ostio looks for these agents
      </h3>
      <ul className="look-list">
        {AGENTS.filter((a) => a.command).map((agent) => (
          <li key={agent.id}>
            <span className="look-command mono">{agent.command}</span>
            <span className="look-name">{agent.name}</span>
            <span className="look-state" data-found={isFound(agent.id) ? 'true' : undefined}>
              {isFound(agent.id) ? 'Found' : 'Not found'}
            </span>
          </li>
        ))}
      </ul>
      <p className="look-help">
        Is yours not found? Open a terminal, type its command from this list and press Enter. If the
        terminal does not know the command either, install the agent again and let it add itself to
        your PATH, the list of folders where your computer looks for programs.
      </p>
      <p className="look-help">
        An agent that is not in this list can still run in a plain terminal.
      </p>
      <div className="approval-actions">
        <Button kind="plain" autoFocus disabled={looking || disabled} onClick={() => void look()}>
          Look again
        </Button>
        <span role="status">{looking ? 'Looking...' : result}</span>
      </div>
    </section>
  )
}

export interface ShareTerminalBarProps {
  name: string
  onShare: (commandText: string) => Promise<void> | void
}

export function ShareTerminalBar({ name, onShare }: ShareTerminalBarProps) {
  const [sent, setSent] = useState(false)

  const handleClick = async () => {
    await onShare(`Share this session in Ostio as ${hubName(name)}\r`)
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
