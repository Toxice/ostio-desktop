import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../ui/Button'
import type { AgentLink, SetupResult } from '../../../shared/types'

const WORDS: Record<AgentLink['state'], string> = {
  missing: '',
  on: 'Connected',
  off: 'Not connected',
  old: 'Update needed',
  manual: 'Manual steps needed',
  unknown: 'Could not check'
}

export interface AgentsProps {
  /** null: it could not check. */
  load: () => Promise<AgentLink[] | null>
  onConnect: (id: string) => Promise<SetupResult>
  onDisconnect: (id: string) => Promise<SetupResult>
}

export function Agents({ load, onConnect, onDisconnect }: AgentsProps) {
  const [agents, setAgents] = useState<AgentLink[] | null>(null)
  const [checking, setChecking] = useState(true)
  const refresh = useCallback(async () => {
    setChecking(true)
    setAgents(await load().catch(() => null))
    setChecking(false)
  }, [load])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const changed = (agent: AgentLink) =>
    setAgents((prev) => prev?.map((a) => (a.id === agent.id ? agent : a)) ?? null)

  return (
    <section className="settings-agents" aria-label="Agents">
      <h3 className="ui-field-label">Agents</h3>
      {checking ? <p role="status">Checking your agents...</p> : null}
      {!checking && agents === null ? (
        <div className="settings-agent-line">
          <span className="settings-agent-state">Could not check your agents.</span>
          <Button kind="plain" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      ) : null}
      {!checking && agents?.length === 0 ? <p>No agents found on this computer.</p> : null}
      {!checking && agents && agents.length > 0 ? (
        <ul className="settings-agents-list">
          {agents.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              onConnect={onConnect}
              onDisconnect={onDisconnect}
              onChanged={changed}
              onRetry={refresh}
            />
          ))}
        </ul>
      ) : null}
    </section>
  )
}

interface AgentRowProps {
  agent: AgentLink
  onConnect: AgentsProps['onConnect']
  onDisconnect: AgentsProps['onDisconnect']
  onChanged: (agent: AgentLink) => void
  onRetry: () => Promise<void>
}

function AgentRow({ agent, onConnect, onDisconnect, onChanged, onRetry }: AgentRowProps) {
  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState(false)
  const [after, setAfter] = useState('')
  const [error, setError] = useState<{ message: string; fix: string; output: string } | null>(null)

  const run = async (word: string, change: AgentsProps['onConnect'], connected: boolean) => {
    if (busy) return
    setBusy(word)
    setAsking(false)
    setError(null)
    setAfter('')
    try {
      const res = await change(agent.id)
      if (res.ok) {
        onChanged(res.agent)
        if (connected) setAfter(res.agent.after)
      } else {
        setError(res)
      }
    } finally {
      setBusy('')
    }
  }
  const connect = () => void run('Connecting...', onConnect, true)
  const disconnect = () => void run('Disconnecting...', onDisconnect, false)

  return (
    <li className="settings-agent" aria-label={agent.name}>
      <div className="settings-agent-line">
        <span className="settings-agent-name">{agent.name}</span>
        <span className="settings-agent-state">{busy || WORDS[agent.state]}</span>
        {asking ? (
          <>
            <Button kind="danger" onClick={disconnect}>
              Disconnect
            </Button>
            {/* Last, where Disconnect was: a double click must not answer the question. */}
            <Button kind="plain" autoFocus onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </>
        ) : agent.state === 'on' ? (
          <Button kind="plain" disabled={!!busy} onClick={() => setAsking(true)}>
            Disconnect
          </Button>
        ) : agent.state === 'off' || agent.state === 'old' ? (
          <Button kind="plain" disabled={!!busy} onClick={connect}>
            {agent.state === 'old' ? 'Update' : 'Connect'}
          </Button>
        ) : agent.state === 'unknown' ? (
          <Button kind="plain" onClick={() => void onRetry()}>
            Try again
          </Button>
        ) : null}
      </div>
      {asking ? (
        <p>{`Disconnect ${agent.name}? Its sessions can no longer exchange messages.`}</p>
      ) : null}
      {agent.problem ? <p>{agent.problem}</p> : null}
      {after ? <p role="status">{after}</p> : null}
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
    </li>
  )
}
