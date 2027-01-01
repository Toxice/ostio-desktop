import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NewSession, ShareTerminalBar } from './NewSession'
import type { AgentDefinition } from '../../../shared/agents'
import type { AgentLink, SetupResult } from '../../../shared/types'

const available: AgentDefinition[] = [
  { id: 'claude', name: 'Claude Code', command: 'claude' },
  { id: 'terminal', name: 'Plain terminal', command: '' }
]

describe('NewSession dialog', () => {
  it('offers only available agents, previews worktree path, and submits startTerminal options', async () => {
    const onCreate = vi.fn(async () => ({ ok: true as const }))
    const onClose = vi.fn()

    render(
      <NewSession
        open={true}
        agents={available}
        onCreate={onCreate}
        onClose={onClose}
      />
    )

    const select = screen.getByLabelText('Agent') as HTMLSelectElement
    const options = Array.from(select.options).map((o) => o.text)
    expect(options).toEqual(['Claude Code', 'Plain terminal'])

    fireEvent.change(screen.getByLabelText('Folder'), { target: { value: 'C:\\repo\\api' } })
    fireEvent.change(screen.getByLabelText('Session name'), { target: { value: 'auth_fix' } })

    // Enable worktree and type branch -> path preview appears before creating!
    fireEvent.click(screen.getByLabelText(/new worktree/i))
    fireEvent.change(screen.getByLabelText('Branch name'), { target: { value: 'feat/auth' } })
    expect(screen.getByText('C:\\repo\\api-feat-auth')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
    })

    expect(onCreate).toHaveBeenCalledWith({
      name: 'auth_fix',
      agentId: 'claude',
      folder: 'C:\\repo\\api',
      worktree: { branch: 'feat/auth' }
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('NewSession for a session that lost its folder', () => {
  it('starts with its name and agent, and keeps what the user types', () => {
    const preset = { name: 'auth_fix', agentId: 'terminal' }
    const dialog = (open: boolean) => (
      <NewSession open={open} preset={preset} agents={available} onCreate={async () => ({ ok: true })} onClose={() => {}} />
    )
    const { rerender } = render(dialog(false))
    rerender(dialog(true))
    expect(screen.getByLabelText('Session name')).toHaveValue('auth_fix')
    expect(screen.getByLabelText('Agent')).toHaveValue('terminal')
    expect(screen.getByLabelText('Folder')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('Session name'), { target: { value: 'other' } })
    rerender(dialog(true))
    expect(screen.getByLabelText('Session name')).toHaveValue('other')
  })
})

describe('NewSession in a folder where another session works', () => {
  const OFFER = 'orders_api already works in this folder. A new worktree gives this session its own copy of the files.'
  const open = (isGit = true) =>
    render(
      <NewSession
        open
        agents={available}
        busyFolders={[{ folder: 'C:\\Code\\shop-api', name: 'orders_api' }]}
        isGitFolder={async () => isGit}
        onCreate={async () => ({ ok: true })}
        onClose={() => {}}
      />
    )
  const type = (label: string, value: string) =>
    act(async () => {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    })

  it('offers a worktree, and fills in the branch', async () => {
    open()
    await type('Session name', 'orders_filter 2')
    await type('Folder', 'C:\\code\\other')
    expect(screen.queryByText(OFFER)).toBeNull()
    await type('Folder', ' c:/code/SHOP-API/ ')
    expect(screen.getByText(OFFER)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use a new worktree' }))
    expect(screen.getByLabelText('Create a new worktree')).toBeChecked()
    expect(screen.getByLabelText('Branch name')).toHaveValue('feat/orders-filter-2')
    expect(screen.getByLabelText('Branch name')).toHaveFocus()
    expect(screen.queryByText(OFFER)).toBeNull()
  })

  it('offers nothing where there is no Git', async () => {
    open(false)
    await type('Folder', 'C:\\Code\\shop-api')
    expect(screen.queryByText(OFFER)).toBeNull()
  })

  it('takes capital letters seriously where the system does', async () => {
    render(
      <NewSession
        open
        agents={available}
        busyFolders={[
          { folder: '/code/shop', name: 'a' },
          { folder: '/code/shop/', name: 'b' }
        ]}
        isGitFolder={async () => true}
        onCreate={async () => ({ ok: true })}
        onClose={() => {}}
      />
    )
    await type('Folder', '/code/Shop')
    expect(screen.queryByText(/already work/)).toBeNull()
    await type('Folder', '/code/shop')
    expect(screen.getByText(/^a and b already work in this folder\./)).toBeInTheDocument()
  })
})

describe('NewSession connects the agent', () => {
  const claude: AgentLink = {
    id: 'claude',
    name: 'Claude Code',
    state: 'off',
    folder: 'C:\\plugins\\claude',
    commands: ['claude plugin install ostio@ostio'],
    note: '',
    after: 'Restart the Claude Code sessions that are open.',
    problem: ''
  }
  const ASK =
    'Claude Code is not connected to Ostio yet. Connecting adds a small plugin to it, so its sessions can exchange messages.'
  const button = (name: string) => screen.getByRole('button', { name })
  const buttons = () => screen.getAllByRole('button').map((b) => b.textContent)

  async function open(links: AgentLink[] | Promise<AgentLink[]>, result?: SetupResult) {
    const order: string[] = []
    const onConnect = vi.fn(async (id: string): Promise<SetupResult> => {
      order.push(`connect ${id}`)
      return result ?? { ok: true, agent: { ...claude, state: 'on' } }
    })
    const onCreate = vi.fn(async () => {
      order.push('create')
      return { ok: true as const }
    })
    await act(async () => {
      render(
        <NewSession
          open
          agents={[...available, { id: 'codex', name: 'Codex CLI', command: 'codex' }]}
          links={Promise.resolve(links)}
          onConnect={onConnect}
          onCreate={onCreate}
          onClose={() => {}}
        />
      )
    })
    fireEvent.change(screen.getByLabelText('Folder'), { target: { value: 'C:\\repo' } })
    fireEvent.change(screen.getByLabelText('Session name'), { target: { value: 'api_work' } })
    return { order, onConnect, onCreate }
  }
  const click = (name: string) =>
    act(async () => {
      fireEvent.click(button(name))
    })

  it('asks, shows what changes, then connects before it creates', async () => {
    const { order } = await open([claude])
    expect(screen.getByText(ASK)).toBeInTheDocument()
    const details = screen.getByText('What changes').closest('details')!
    expect(details).toHaveTextContent('C:\\plugins\\claude')
    expect(details).toHaveTextContent('claude plugin install ostio@ostio')
    await click('Connect and create')
    expect(order).toEqual(['connect claude', 'create'])
  })

  it('can create without connecting', async () => {
    const { order } = await open([claude])
    await click('Create without connecting')
    expect(order).toEqual(['create'])
  })

  it('checks the fields before it changes anything', async () => {
    const { order } = await open([claude])
    fireEvent.change(screen.getByLabelText('Folder'), { target: { value: ' ' } })
    await click('Connect and create')
    expect(order).toEqual([])
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a folder first.')
  })

  it('creates nothing when connecting fails, and shows why', async () => {
    const { order } = await open([claude], {
      ok: false,
      message: 'Claude Code could not be connected.',
      fix: 'Close its open sessions and try again.',
      output: 'failed: claude plugin install'
    })
    await click('Connect and create')
    expect(order).toEqual(['connect claude'])
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Claude Code could not be connected. Close its open sessions and try again.'
    )
    expect(screen.getByText('Details').closest('details')).toHaveTextContent('failed: claude plugin install')
    await click('Create without connecting')
    expect(order).toEqual(['connect claude', 'create'])
  })

  it('asks for an update of an old plugin, and shows the note of the agent', async () => {
    await open([{ ...claude, state: 'old', note: 'After it starts, open /plugin there once.' }])
    expect(screen.getByText('Claude Code needs an update of its Ostio plugin.')).toBeInTheDocument()
    expect(screen.getByText('After it starts, open /plugin there once.')).toBeInTheDocument()
    expect(button('Connect and create')).toBeEnabled()
  })

  it('creates nothing for a dialog that was dismissed, also when it is open again', async () => {
    let answer!: (r: SetupResult) => void
    const onCreate = vi.fn(async () => ({ ok: true as const }))
    const onClose = vi.fn()
    const links = Promise.resolve([claude])
    const dialog = (open: boolean) => (
      <NewSession
        open={open}
        agents={available}
        links={links}
        onConnect={() => new Promise<SetupResult>((r) => (answer = r))}
        onCreate={onCreate}
        onClose={onClose}
      />
    )
    const { rerender } = render(dialog(true))
    await act(async () => {})
    fireEvent.change(screen.getByLabelText('Folder'), { target: { value: 'C:\\repo' } })
    fireEvent.change(screen.getByLabelText('Session name'), { target: { value: 'api_work' } })
    await click('Connect and create')
    expect(button('Connecting...')).toBeDisabled()
    rerender(dialog(false))
    rerender(dialog(true))
    expect(button('Connect and create')).toBeEnabled()
    await act(async () => answer({ ok: true, agent: { ...claude, state: 'on' } }))
    expect(onCreate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows the problem that setup would meet', async () => {
    await open([{ ...claude, problem: 'Claude Code has a newer Ostio plugin.' }])
    expect(screen.getByText('Claude Code has a newer Ostio plugin.')).toBeInTheDocument()
  })

  it('stays as it was when there is nothing to connect', async () => {
    for (const links of [[], [{ ...claude, state: 'on' as const }], [{ ...claude, state: 'unknown' as const }]]) {
      await open(links)
      expect(buttons()).toContain('Create session')
      expect(buttons()).not.toContain('Create without connecting')
      cleanup()
    }
    await open([claude, { ...claude, id: 'codex', name: 'Codex CLI', state: 'manual' }])
    fireEvent.change(screen.getByLabelText('Agent'), { target: { value: 'codex' } })
    expect(screen.getByText(/^Ostio can start Codex CLI, but cannot connect it by itself yet\./)).toBeInTheDocument()
    expect(buttons()).toContain('Create session')
    fireEvent.change(screen.getByLabelText('Agent'), { target: { value: 'terminal' } })
    expect(screen.queryByText(/cannot connect it by itself/)).toBeNull()
  })

  it('waits for the answer when the user is faster, and then asks', async () => {
    let answer!: (links: AgentLink[]) => void
    const { order } = await open(new Promise<AgentLink[]>((r) => (answer = r)))
    await click('Create session')
    expect(screen.getByText('Checking Claude Code...')).toBeInTheDocument()
    expect(order).toEqual([])
    await act(async () => answer([claude]))
    expect(order).toEqual([])
    expect(button('Connect and create')).toBeEnabled()
    cleanup()

    const quick = await open(new Promise<AgentLink[]>((r) => (answer = r)))
    await click('Create session')
    await act(async () => answer([{ ...claude, state: 'on' }]))
    expect(quick.order).toEqual(['create'])
  })
})

describe('NewSession without the agent of the user', () => {
  const codex: AgentDefinition = { id: 'codex', name: 'Codex CLI', command: 'codex' }

  async function look(answer: () => Promise<AgentDefinition[]>) {
    const Dialog = () => {
      const [agents, setAgents] = useState(available)
      return (
        <NewSession
          open
          agents={agents}
          onLookAgain={async () => {
            const list = await answer()
            setAgents(list)
            return list
          }}
          onCreate={async () => ({ ok: true as const })}
          onClose={() => {}}
        />
      )
    }
    render(<Dialog />)
    fireEvent.change(screen.getByLabelText('Session name'), { target: { value: 'kept' } })
    fireEvent.click(screen.getByRole('button', { name: 'My agent is not here' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Look again' }))
    })
  }
  const row = (name: string) => screen.getByText(name, { selector: '.look-name' }).closest('li')

  it('says which agents it looks for, and finds one that was installed meanwhile', async () => {
    await look(async () => [available[0], codex, available[1]])
    expect(row('Claude Code')).toHaveTextContent('claude')
    expect(row('Claude Code')).toHaveTextContent('Found')
    expect(row('Gemini CLI')).toHaveTextContent('Not found')
    expect(screen.queryByText('Plain terminal', { selector: '.look-name' })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Found Codex CLI. You can choose it now.')
    expect(screen.getByLabelText('Agent')).toHaveValue('codex')
    expect(screen.getByLabelText('Session name')).toHaveValue('kept')
  })

  it('says so when nothing new is there, or when it could not look', async () => {
    await look(async () => available)
    expect(screen.getByRole('status')).toHaveTextContent('Nothing new was found.')
    expect(screen.getByLabelText('Agent')).toHaveValue('claude')
    cleanup()
    await look(async () => {
      throw new Error('no answer')
    })
    expect(screen.getByRole('status')).toHaveTextContent('Could not look for agents. Try again.')
  })
})

describe('ShareTerminalBar', () => {
  it('writes Share this session in Ostio as <name> only after the user clicks the button', async () => {
    const onShare = vi.fn(async () => {})
    const { rerender } = render(<ShareTerminalBar name="auth_fix" onShare={onShare} />)

    expect(onShare).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share with other agents' }))
    })
    expect(onShare).toHaveBeenCalledTimes(1)
    expect(onShare).toHaveBeenCalledWith('Share this session in Ostio as auth_fix\r')
    rerender(<ShareTerminalBar name="My Agent 2" onShare={onShare} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Share/ }))
    })
    expect(onShare).toHaveBeenLastCalledWith('Share this session in Ostio as my_agent_2\r')
  })
})
