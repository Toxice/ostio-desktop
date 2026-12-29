// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { NewSession, ShareTerminalBar } from './NewSession'
import type { AgentDefinition } from '../../../shared/agents'

afterEach(() => {
  cleanup()
})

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

describe('ShareTerminalBar', () => {
  it('writes Share this session in Ostio as <name> only after the user clicks the button', async () => {
    const onShare = vi.fn(async () => {})
    render(<ShareTerminalBar name="auth_fix" onShare={onShare} />)

    expect(onShare).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share with other agents' }))
    })
    expect(onShare).toHaveBeenCalledTimes(1)
    expect(onShare).toHaveBeenCalledWith('Share this session in Ostio as auth_fix\r')
  })
})
