// @vitest-environment jsdom
import { Profiler } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Composer, insertIntoComposer } from './Composer'
import { Messages } from './Messages'
import { SessionList } from '../list/SessionList'
import { useStore } from '../../state/store'
import type { Bridge, Message, Talk } from '../../../shared/types'
import type { Row } from '../../state/rows'

function makeBridge(overrides: Partial<Bridge> = {}): Bridge {
  return {
    onState: () => () => {},
    onConnection: () => () => {},
    restartEngine: vi.fn(async () => ({ ok: true as const })),
    allow: vi.fn(async () => ({ ok: true as const })),
    allowEach: vi.fn(async () => ({ ok: true as const })),
    refuse: vi.fn(async () => ({ ok: true as const })),
    pause: vi.fn(async () => ({ ok: true as const })),
    goOn: vi.fn(async () => ({ ok: true as const })),
    setAfterTurn: vi.fn(async () => ({ ok: true as const })),
    write: vi.fn(async () => ({ ok: true as const })),
    chooseFiles: vi.fn(async () => ({ ok: true as const })),
    confirmRequest: vi.fn(async () => ({ ok: true as const })),
    refuseRequest: vi.fn(async () => ({ ok: true as const })),
    getSettings: vi.fn(async () => ({
      theme: 'system' as const,
      notifications: true,
      terminalAlwaysDark: false,
      closeTo: 'tray' as const,
      zoom: 1,
      sidebarWidth: 260,
      sidebarCollapsed: false,
      pins: [],
      readPositions: {}
    })),
    saveSettings: vi.fn(async () => ({
      theme: 'system' as const,
      notifications: true,
      terminalAlwaysDark: false,
      closeTo: 'tray' as const,
      zoom: 1,
      sidebarWidth: 260,
      sidebarCollapsed: false,
      pins: [],
      readPositions: {}
    })),
    availableAgents: vi.fn(async () => []),
    agentLinks: vi.fn(async () => []),
    connectAgent: vi.fn(async () => ({ ok: false as const, message: '', fix: '', output: '' })),
    disconnectAgent: vi.fn(async () => ({ ok: false as const, message: '', fix: '', output: '' })),
    startTerminal: vi.fn(async () => ({ ok: false as const, message: '', fix: '' })),
    writeTerminal: vi.fn(async () => ({ ok: true as const })),
    resizeTerminal: vi.fn(async () => ({ ok: true as const })),
    closeSession: vi.fn(async () => ({ ok: true as const })),
    getTerminalBuffer: vi.fn(async () => ''),
    onTerminals: () => () => {},
    onTerminalData: () => () => {},
    pickFolder: vi.fn(async () => null),
    openExternalTerminal: vi.fn(async () => ({ ok: true as const })),
    openExternalUrl: vi.fn(async () => ({ ok: true as const })),
    onOpenWaiting: () => () => {},
    gitChanges: vi.fn(async () => ({ kind: 'ok' as const, files: [] })),
    previewAttachment: vi.fn(async () => ({ ok: true as const, text: '' })),
    gitFileDiff: vi.fn(async () => ''),
    showSessionMenu: vi.fn(async () => null),
    ...overrides
  }
}

function makeTalk(id: string, messages: Message[]): Talk {
  return {
    id,
    a: 'api_work',
    b: 'landing_page',
    state: 'open',
    each_time: false,
    stopped: false,
    after_turn_only: false,
    hour: messages.length,
    messages
  }
}

afterEach(() => {
  cleanup()
  delete window.ostio
  useStore.setState({ drafts: {} })
})

describe('Composer', () => {
  it('labels target, sends on Enter, adds newline on Shift+Enter, keeps text on failure, and keeps per-session drafts', async () => {
    const write = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        message: 'Conversation is paused.',
        fix: 'Select Continue first.'
      })
      .mockResolvedValueOnce({ ok: true as const })
    window.ostio = makeBridge({ write })

    const talkA = makeTalk('talk-a', [])
    const talkB = makeTalk('talk-b', [])

    const { rerender } = render(
      <Composer draftKey="session-a" target={{ kind: 'talk', talk: talkA }} />
    )

    const textarea = screen.getByPlaceholderText('Message both agents') as HTMLTextAreaElement
    fireEvent.change(textarea, { target: { value: 'Line 1' } })

    // Shift+Enter does NOT send
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true })
    expect(write).not.toHaveBeenCalled()

    // Enter sends -> fails -> text stays and error shows
    await act(async () => {
      fireEvent.keyDown(textarea, { key: 'Enter' })
    })
    expect(write).toHaveBeenCalledWith('talk-a', 'Line 1')
    expect(textarea.value).toBe('Line 1')
    expect(screen.getByText(/Conversation is paused/i)).toBeInTheDocument()

    // Switch to session-b -> empty draft, switch back -> session-a draft preserved!
    rerender(<Composer draftKey="session-b" target={{ kind: 'talk', talk: talkB }} />)
    expect((screen.getByPlaceholderText('Message both agents') as HTMLTextAreaElement).value).toBe('')

    rerender(<Composer draftKey="session-a" target={{ kind: 'talk', talk: talkA }} />)
    const back = screen.getByPlaceholderText('Message both agents') as HTMLTextAreaElement
    expect(back.value).toBe('Line 1')

    // insertIntoComposer appends into active composer
    act(() => {
      insertIntoComposer('file.ts:10')
    })
    expect(back.value).toContain('file.ts:10')

    // Second Enter succeeds -> clears draft
    await act(async () => {
      fireEvent.keyDown(back, { key: 'Enter' })
    })
    expect(back.value).toBe('')
  })

  it('uses Copy button when target is copy', () => {
    render(<Composer draftKey="ext" target={{ kind: 'copy' }} />)
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })
})

describe('Messages list and performance', () => {
  it('shows 100-message banner, shows RTL text, and renders only one new row without re-rendering SessionList', () => {
    const initialMessages: Message[] = Array.from({ length: 100 }, (_, i) => ({
      id: `m${i + 1}`,
      from: i % 2 === 0 ? 'api_work' : 'landing_page',
      text: i === 0 ? 'שלום' : `Message number ${i + 1}`,
      at: '2026-12-29T10:00:00Z',
      state: 'read'
    }))

    const rows: Row[] = [
      {
        id: 'claude:1',
        name: 'api_work',
        agent: 'Claude Code',
        folder: 'C:\\repo\\api',
        line: 'Working',
        state: 'working',
        needsYou: false,
        unread: 0,
        place: 'local'
      }
    ]

    let sessionListBodyRenders = 0
    const onSelectSession = () => {}
    const onSelectWaiting = () => {}
    const onResize = () => {}
    const onNewSession = () => {}
    const onSelectTalk = () => {}
    const onMarkRead = () => {}

    const talk1 = makeTalk('talk-1', initialMessages)
    const emptyWaiting: never[] = []

    const ProfiledSessionList = () => {
      const openSession = useStore((s) => s.openSession)
      const width = useStore((s) => s.sidebarWidth)
      const collapsed = useStore((s) => s.sidebarCollapsed)
      return (
        <Profiler
          id="session-list"
          onRender={() => {
            sessionListBodyRenders++
          }}
        >
          <SessionList
            rows={rows}
            waiting={emptyWaiting}
            openSession={openSession}
            width={width}
            collapsed={collapsed}
            onSelectSession={onSelectSession}
            onSelectWaiting={onSelectWaiting}
            onResize={onResize}
            onNewSession={onNewSession}
          />
        </Profiler>
      )
    }

    const MessagesHarness = () => {
      const talks = useStore((s) => s.state?.talks ?? [])
      return (
        <Messages
          sessionId="claude:1"
          sessionName="api_work"
          talks={talks}
          activeTalkId="talk-1"
          onSelectTalk={onSelectTalk}
          canDelivery={true}
          windowFocused={true}
          onMarkRead={onMarkRead}
        />
      )
    }

    useStore.setState({
      openSession: 'claude:1',
      state: {
        door: '',
        door_checked: false,
        agents: [],
        connections: [],
        requests: [],
        pending: [],
        reach: [],
        events: [],
        problems: [],
        sessions: [],
        talks: [talk1],
        remote: [],
        pending_sends: [],
        storage: []
      }
    })

    render(
      <div>
        <ProfiledSessionList />
        <MessagesHarness />
      </div>
    )

    expect(screen.getByText('Showing the latest 100 messages')).toBeInTheDocument()
    expect(screen.getByText('שלום')).toHaveAttribute('dir', 'auto')
    expect(sessionListBodyRenders).toBe(1)

    // Add 101st message through the live store while keeping prior message references stable
    const talk2 = makeTalk('talk-1', [
      ...initialMessages,
      {
        id: 'm101',
        from: 'landing_page',
        text: 'Brand new message 101',
        at: '2026-12-29T10:05:00Z',
        state: 'waiting'
      }
    ])

    act(() => {
      const prev = useStore.getState().state!
      useStore.getState().setState({ ...prev, talks: [talk2] })
    })

    expect(screen.getByText('Brand new message 101')).toBeInTheDocument()
    expect(sessionListBodyRenders).toBe(1)
  })
})
