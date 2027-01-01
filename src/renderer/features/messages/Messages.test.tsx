// @vitest-environment jsdom
import { Profiler } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Composer } from './Composer'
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
    lastSessions: vi.fn(async () => []),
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

const NO_ROWS: Row[] = []
const lineProps = { rows: NO_ROWS, onOpenTerminal: () => {}, onStartAgain: async () => null }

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
          allTalks={talks}
          onOpenMessage={() => {}}
          onOpenWaiting={() => {}}
          {...lineProps}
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

    expect(screen.queryByText('Showing the latest 100 messages')).toBeNull()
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
    expect(screen.getByText('Showing the latest 100 messages')).toBeInTheDocument()
    expect(sessionListBodyRenders).toBe(1)
  })

  describe('older messages and search', () => {
    const many = (n: number): Message[] =>
      Array.from({ length: n }, (_, i) => ({
        id: `m${i + 1}`,
        from: i % 2 ? 'api_work' : 'landing_page',
        text: `Text ${i + 1}.`,
        at: new Date(Date.UTC(2026, 11, 28, 8, i)).toISOString(),
        state: 'read'
      }))
    const other: Talk = {
      ...makeTalk('t2', [{ id: 'x1', from: 'docs', text: 'We use the Date Format ISO.', at: new Date(2026, 11, 28, 9, 5).toISOString(), state: 'read' }]),
      a: 'docs'
    }
    const view = (talks: Talk[], o: Partial<Parameters<typeof Messages>[0]> = {}) => (
      <Messages
        sessionId="claude:1"
        sessionName="api_work"
        talks={talks.slice(0, 1)}
        allTalks={talks}
        onSelectTalk={() => {}}
        onOpenMessage={() => {}}
        onOpenWaiting={() => {}}
        {...lineProps}
        canDelivery
        windowFocused
        onMarkRead={() => {}}
        {...o}
      />
    )
    const shown = () => screen.getAllByRole('article').length
    const BEGINNING = 'This is the beginning. Messages are kept for 7 days.'

    it('draws the last 100, and all of them after "Show older messages"', () => {
      render(view([makeTalk('t1', many(140))]))
      expect(shown()).toBe(100)
      expect(screen.queryByText('Text 40.')).toBeNull()
      expect(screen.queryByText(BEGINNING)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Show older messages' }))
      expect(shown()).toBe(140)
      expect(screen.getByText(BEGINNING)).toBeInTheDocument()
      expect(screen.queryByText('Showing the latest 100 messages')).toBeNull()
    })

    it('speaks of a beginning only where older messages may be gone', () => {
      const one = (daysAgo: number) =>
        makeTalk('t1', [{ ...many(1)[0], at: new Date(Date.now() - daysAgo * 86_400_000).toISOString() }])
      const { rerender } = render(view([one(1)]))
      expect(screen.queryByText(BEGINNING)).toBeNull()
      rerender(view([one(6.5)]))
      expect(screen.getByText(BEGINNING)).toBeInTheDocument()
    })

    it('keeps its first message while the user reads further up and a new one arrives', () => {
      const { rerender } = render(view([makeTalk('t1', many(140))]))
      const list = screen.getByRole('region', { name: 'Messages' })
      Object.defineProperties(list, { scrollHeight: { value: 5000 }, clientHeight: { value: 400 } })
      list.scrollTop = 1000
      fireEvent.scroll(list)
      rerender(view([makeTalk('t1', many(141))]))
      expect(screen.getByText('Text 41.')).toBeInTheDocument()
      expect(list.scrollTop).toBe(1000)
    })

    it('finds a message in any conversation, and opens it', () => {
      const onOpenMessage = vi.fn()
      render(view([makeTalk('t1', many(3)), other], { onOpenMessage }))
      fireEvent.click(screen.getByRole('button', { name: 'Search messages' }))
      const box = screen.getByLabelText('Search all messages')
      expect(box).toHaveFocus()
      expect(screen.getByText('Type a word to search all conversations.')).toBeInTheDocument()

      fireEvent.change(box, { target: { value: 'date format' } })
      expect(screen.getByRole('status')).toHaveTextContent('1 message, newest first')
      const result = screen.getByRole('button', { name: /docs to landing_page/ })
      expect(result).toHaveTextContent('28 December, 09:05')
      expect(result.querySelector('mark')).toHaveTextContent('Date Format')
      fireEvent.click(result)
      expect(onOpenMessage).toHaveBeenCalledWith('t2', 'x1')
      expect(screen.queryByLabelText('Search all messages')).toBeNull()
    })

    it('says when nothing was found, and goes back to where it was', () => {
      render(view([makeTalk('t1', many(3))]))
      fireEvent.click(screen.getByRole('button', { name: 'Search messages' }))
      fireEvent.change(screen.getByLabelText('Search all messages'), { target: { value: 'nowhere' } })
      expect(screen.getByText('No message contains this text. Messages are kept for 7 days.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Back to the messages' }))
      expect(screen.getByRole('button', { name: 'Search messages' })).toHaveFocus()
      expect(shown()).toBe(3)
    })

    it('takes nothing for read behind the search, and comes back to the end of the list', () => {
      const onMarkRead = vi.fn()
      const { rerender } = render(view([makeTalk('t1', many(3))], { onMarkRead }))
      onMarkRead.mockClear()
      fireEvent.click(screen.getByRole('button', { name: 'Search messages' }))
      rerender(view([makeTalk('t1', many(4))], { onMarkRead }))
      expect(onMarkRead).not.toHaveBeenCalled()

      const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(5000)
      fireEvent.click(screen.getByRole('button', { name: 'Back to the messages' }))
      expect(screen.getByRole('region', { name: 'Messages' }).scrollTop).toBe(5000)
      expect(onMarkRead).toHaveBeenCalledWith('t1', 'm4')
      height.mockRestore()
    })

    it('shows an old message that was found, and does not take the newest for read', () => {
      const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(5000)
      const onMarkRead = vi.fn()
      render(view([makeTalk('t1', many(140))], { found: { talkId: 't1', messageId: 'm2' }, onMarkRead }))
      expect(screen.getByText('Text 2.').closest('article')).toHaveAttribute('data-found', 'true')
      expect(onMarkRead).not.toHaveBeenCalled()
      height.mockRestore()
    })
  })

  describe('one question to several agents', () => {
    const Q = 'Do you still call GET /orders/all?'
    const now = Date.now()
    const ask = (b: string, state: string, answer?: string): Talk => ({
      ...makeTalk(`t-${b}`, [
        { id: `q-${b}`, from: 'api_work', text: Q, at: new Date(now - 60_000).toISOString(), state },
        ...(answer ? [{ id: `a-${b}`, from: b, text: answer, at: new Date(now).toISOString(), state: 'read' }] : [])
      ]),
      b
    })
    const talks = [ask('web', 'read', 'No.\u202E'), ask('docs', 'read'), ask('mobile', 'held'), ask('cli', 'refused')]
    const view = (o: Partial<Parameters<typeof Messages>[0]> = {}) => (
      <Messages
        sessionId="claude:1"
        sessionName="api_work"
        talks={talks}
        allTalks={talks}
        onSelectTalk={() => {}}
        onOpenMessage={() => {}}
        onOpenWaiting={() => {}}
        {...lineProps}
        canDelivery
        windowFocused
        onMarkRead={() => {}}
        {...o}
      />
    )

    it('is one group with the state of each, and leads to the card or the conversation', () => {
      const onSelectTalk = vi.fn()
      const onOpenWaiting = vi.fn()
      render(view({ onSelectTalk, onOpenWaiting }))
      expect(screen.getByRole('status')).toHaveTextContent('1 of 4 answered')
      expect(screen.getAllByText(Q)).toHaveLength(1)
      expect(screen.getByRole('button', { name: 'web No.' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'cli You refused it. Nothing was delivered' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'docs Read. No reply yet' }))
      expect(onSelectTalk).toHaveBeenCalledWith('t-docs')
      fireEvent.click(screen.getByRole('button', { name: 'mobile Waits for your Allow' }))
      expect(onOpenWaiting).toHaveBeenCalledWith('t-mobile')
    })

    it('stands in the menu beside the conversations, and is not shown to the receivers', () => {
      const onSelectTalk = vi.fn()
      const { rerender } = render(view({ activeTalkId: 't-web', onSelectTalk }))
      fireEvent.click(screen.getByRole('button', { name: 'api_work and web' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'api_work to 4 sessions, 1 of 4 answered' }))
      expect(onSelectTalk).toHaveBeenCalledWith('group:q-web')
      rerender(view({ sessionName: 'web', talks: [talks[0]] }))
      expect(screen.queryByText(/of 4 answered/)).toBeNull()
    })
  })

  it('says under the last message why it has not arrived, with the step that helps', () => {
    const row: Row = {
      id: 'claude:2',
      name: 'landing_page',
      agent: 'Claude Code',
      folder: 'C:\\repo',
      line: '',
      state: 'broken',
      needsYou: false,
      unread: 0,
      place: 'local',
      terminalId: 'x',
      ended: true
    }
    const talk = makeTalk('t1', [
      { id: 'm1', from: 'api_work', text: 'Old', at: '2026-12-29T10:00:00Z', state: 'read' },
      { id: 'm2', from: 'api_work', text: 'New', at: '2026-12-29T10:01:00Z', state: 'waiting' }
    ])
    const onOpenTerminal = vi.fn()
    const onStartAgain = vi.fn(async () => 'Folder does not exist.')
    render(
      <Messages
        sessionId="claude:1"
        sessionName="api_work"
        talks={[talk]}
        allTalks={[talk]}
        rows={[row]}
        onSelectTalk={() => {}}
        onOpenMessage={() => {}}
        onOpenWaiting={() => {}}
        onOpenTerminal={onOpenTerminal}
        onStartAgain={onStartAgain}
        canDelivery
        windowFocused
        onMarkRead={() => {}}
      />
    )
    expect(screen.getAllByText(/Not delivered/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'See its last lines' }))
    expect(onOpenTerminal).toHaveBeenCalledWith(row)
    fireEvent.click(screen.getByRole('button', { name: 'Start landing_page again' }))
    expect(onStartAgain).toHaveBeenCalledWith(row)
    return screen.findByText('Folder does not exist.')
  })
})
