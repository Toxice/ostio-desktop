import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SessionList } from './SessionList'
import { TitleBar } from './TitleBar'
import type { Row } from '../../state/rows'
import type { Waiting } from '../../state/waiting'

const sampleRows: Row[] = [
  {
    id: 'claude:1',
    name: 'api_work',
    agent: 'Claude Code',
    folder: 'C:\\repo\\api',
    line: 'Tests pass on this branch',
    state: 'working',
    needsYou: false,
    unread: 0,
    place: 'local'
  },
  {
    id: 'friend:dana/landing',
    name: 'dana/landing',
    agent: 'Claude Code',
    folder: '',
    line: 'Working',
    state: 'working',
    needsYou: false,
    unread: 1,
    place: 'friend'
  }
]

describe('SessionList and TitleBar', () => {
  it('draws the Ostio mark: two nodes joined by a curve, with a bar on top', () => {
    const { container } = render(
      <TitleBar
        waitingCount={0}
        sidebarCollapsed={false}
        onToggleSidebar={() => {}}
        onJumpWaiting={() => {}}
      />
    )
    const logo = container.querySelector('.titlebar-logo')
    expect(logo?.querySelectorAll('circle')).toHaveLength(2)
    expect(logo?.querySelectorAll('path')).toHaveLength(2)
  })

  it('closes a session from its own row, and has no such button for a friend', async () => {
    const onClose = vi.fn()
    const onSelect = vi.fn()
    const inTerminal = { ...sampleRows[0], id: 'claude:9', name: 'docs', terminalId: 't9' }
    render(
      <SessionList
        rows={[inTerminal, ...sampleRows]}
        waiting={[]}
        openSession={null}
        width={260}
        collapsed={false}
        onSelectSession={onSelect}
        onSelectWaiting={() => {}}
        onResize={() => {}}
        onNewSession={() => {}}
        onCloseSession={onClose}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Close docs' }))
    expect(onClose).toHaveBeenLastCalledWith(inTerminal)
    // started elsewhere: it goes on there
    await userEvent.click(screen.getByRole('button', { name: 'Stop sharing api_work' }))
    expect(onClose).toHaveBeenLastCalledWith(sampleRows[0])
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /^(Close|Stop sharing) dana/ })).toBeNull()
  })

  it('shows which session is the orchestrator, in place of its agent', () => {
    const list = (orchestrator: string | null) => (
      <SessionList
        rows={sampleRows}
        waiting={[]}
        openSession={null}
        orchestrator={orchestrator}
        width={260}
        collapsed={false}
        onSelectSession={() => {}}
        onSelectWaiting={() => {}}
        onResize={() => {}}
        onNewSession={() => {}}
      />
    )
    const { rerender } = render(list(null))
    expect(screen.queryByText('Orchestrator')).toBeNull()
    rerender(list('claude:1'))
    expect(screen.getByRole('button', { name: 'api_work, Claude Code, Orchestrator, Working' })).toHaveTextContent('Orchestrator')
  })

  it('hides Needs you section and title-bar count badge when nothing is waiting', () => {
    render(
      <div>
        <TitleBar
          waitingCount={0}
          sessionName="api_work"
          sessionDetail="api"
          sidebarCollapsed={false}
          onToggleSidebar={() => {}}
          onJumpWaiting={() => {}}
        />
        <SessionList
          rows={sampleRows}
          waiting={[]}
          openSession="claude:1"
          width={260}
          collapsed={false}
          onSelectSession={() => {}}
          onSelectWaiting={() => {}}
          onResize={() => {}}
          onNewSession={() => {}}
        />
      </div>
    )

    expect(screen.queryByText('Needs you')).not.toBeInTheDocument()
    expect(screen.queryByText(/need you/i)).not.toBeInTheDocument()
    expect(screen.getByText('This computer')).toBeInTheDocument()
    expect(screen.getByText('Friends')).toBeInTheDocument()
  })

  it('shows Needs you items and count badge when waiting items exist and resizes with arrow keys', async () => {
    const user = userEvent.setup()
    const onResize = vi.fn()
    const onSelectWaiting = vi.fn()

    const waiting: Waiting[] = [
      {
        kind: 'connect',
        id: 'connect:r1',
        at: '2026-12-29T10:00:00Z',
        request: {
          id: 'r1',
          name: 'dana',
          said_name: 'dana',
          address: 'dana.example',
          back_invite: false,
          asked: '2026-12-29T10:00:00Z'
        }
      }
    ]

    render(
      <div>
        <TitleBar
          waitingCount={1}
          sessionName="api_work"
          sessionDetail="api"
          sidebarCollapsed={false}
          onToggleSidebar={() => {}}
          onJumpWaiting={() => {}}
        />
        <SessionList
          rows={sampleRows}
          waiting={waiting}
          openSession="claude:1"
          width={260}
          collapsed={false}
          onSelectSession={() => {}}
          onSelectWaiting={onSelectWaiting}
          onResize={onResize}
          onNewSession={() => {}}
        />
      </div>
    )

    expect(screen.getByText('1 needs you')).toBeInTheDocument()
    expect(screen.getByText('Needs you')).toBeInTheDocument()
    const waitButton = screen.getByRole('button', { name: /dana.*wants to connect/i })
    await user.click(waitButton)
    expect(onSelectWaiting).toHaveBeenCalledWith(waiting[0])

    const separator = screen.getByRole('separator', { name: /resize session list/i })
    separator.focus()
    await user.keyboard('{ArrowRight}')
    expect(onResize).toHaveBeenCalledWith(272)
  })
})
