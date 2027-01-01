// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ApprovalCard } from './ApprovalCard'
import type { Bridge, FileRef, Session, StorageProfile } from '../../../shared/types'
import type { Waiting } from '../../state/waiting'

function makeMockBridge(overrides: Partial<Bridge> = {}): Bridge {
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
    lastSessions: vi.fn(async () => []),
    previewAttachment: vi.fn(async () => ({ ok: true as const, text: '' })),
    gitChanges: vi.fn(async () => ({ kind: 'ok' as const, files: [] })),
    gitFileDiff: vi.fn(async () => ''),
    showSessionMenu: vi.fn(async () => null),
    ...overrides
  }
}

const baseSessions: Session[] = [
  {
    id: 'claude:1',
    agent: 'Claude Code',
    name: 'api_work',
    folder: 'C:\\repo\\api',
    status: 'working',
    asks: false,
    blind: false,
    seen: '2026-12-29T10:00:00Z'
  },
  {
    id: 'codex:2',
    agent: 'Codex CLI',
    name: 'db_schema',
    folder: 'C:\\repo\\db',
    status: 'idle',
    asks: false,
    blind: true,
    seen: '2026-12-29T10:00:00Z'
  }
]

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete window.ostio
})

describe('MessageApproval', () => {
  it('names both sides, labels friend-typed messages, renders markup as plain text, and enables Allow after 1s', async () => {
    const allow = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ allow })

    const item: Waiting = {
      kind: 'message',
      id: 'message:t1',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't1',
        a: 'auth_fix',
        b: 'api_work',
        state: 'asked',
        each_time: false,
        stopped: false,
        hour: 1,
        messages: []
      },
      messages: [
        {
          id: 'm1',
          from: 'auth_fix',
          text: '<img src=x onerror=alert(1)> Which header?',
          at: '2026-12-29T10:00:00Z',
          state: 'held',
          person: true
        }
      ]
    }

    const { container } = render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)

    expect(screen.getByRole('heading', { name: 'auth_fix wants to message api_work' })).toBeInTheDocument()
    expect(screen.getByText(/written by a person/i)).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('<img src=x onerror=alert(1)> Which header?')).toBeInTheDocument()

    const allowBtn = screen.getByRole('button', { name: 'Allow' })
    expect(allowBtn).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(allowBtn).toBeEnabled()

    await act(async () => {
      fireEvent.click(allowBtn)
    })
    expect(allow).toHaveBeenCalledTimes(1)
    expect(allow).toHaveBeenCalledWith('t1', ['m1'])
  })

  it('requires two-step confirmation when receiving local session has asks or blind', async () => {
    const allow = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ allow })

    const item: Waiting = {
      kind: 'message',
      id: 'message:t2',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't2',
        a: 'auth_fix',
        b: 'db_schema',
        state: 'asked',
        each_time: true,
        stopped: false,
        hour: 1,
        messages: []
      },
      messages: [
        { id: 'm1', from: 'auth_fix', text: 'Run migration?', at: '2026-12-29T10:00:00Z', state: 'held' }
      ]
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)
    expect(screen.getByRole('button', { name: 'Allow, stop asking' })).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    })
    expect(allow).not.toHaveBeenCalled()
    expect(
      screen.getByText('This agent may act without asking you. Select Allow again to continue.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    })
    expect(allow).toHaveBeenCalledWith('t2', ['m1'])
  })

  it('starts the wait again, and does not stay disabled, when the receiver begins to act without asking', async () => {
    const allow = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ allow })
    const item: Waiting = {
      kind: 'message',
      id: 'message:t9',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't9',
        a: 'auth_fix',
        b: 'api_work',
        state: 'asked',
        each_time: false,
        stopped: false,
        hour: 1,
        messages: []
      },
      messages: [
        { id: 'm1', from: 'auth_fix', text: 'Which header?', at: '2026-12-29T10:00:00Z', state: 'held' }
      ]
    }
    const allowBtn = () => screen.getByRole('button', { name: 'Allow' })
    const wait = () => act(async () => void vi.advanceTimersByTime(1000))

    const { rerender } = render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)
    await wait()
    expect(allowBtn()).toBeEnabled()

    const blind = baseSessions.map((s) => (s.name === 'api_work' ? { ...s, blind: true } : s))
    rerender(<ApprovalCard item={item} sessions={blind} storage={[]} />)
    expect(allowBtn()).toBeDisabled()
    await wait()
    expect(allowBtn()).toBeEnabled()

    // The new risk still needs its second yes
    await act(async () => void fireEvent.click(allowBtn()))
    expect(allow).not.toHaveBeenCalled()
    await wait()
    await act(async () => void fireEvent.click(allowBtn()))
    expect(allow).toHaveBeenCalledWith('t9', ['m1'])
  })

  it.each([
    ['Hebrew', 'שלום עולם', 'שלום עולם'],
    ['Arabic', 'مرحبا بالعالم', 'مرحبا بالعالم'],
    ['mixed', 'תריץ npm test בבקשה', 'תריץ npm test בבקשה'],
    ['direction controls', 'delete \u202Eeno\u202C \u2066now\u2069', 'delete eno now']
  ])('shows a %s message and allows it after the reading wait', async (_name, text, shown) => {
    const allow = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ allow })
    const item: Waiting = {
      kind: 'message',
      id: 'message:t5',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't5',
        a: 'auth_fix',
        b: 'api_work',
        state: 'asked',
        each_time: false,
        stopped: false,
        hour: 1,
        messages: []
      },
      messages: [{ id: 'm1', from: 'auth_fix', text, at: '2026-12-29T10:00:00Z', state: 'held' }]
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)

    expect(screen.getByText(shown)).toHaveAttribute('dir', 'auto')
    const allowBtn = screen.getByRole('button', { name: 'Allow' })
    await act(async () => {
      vi.advanceTimersByTime(999)
    })
    expect(allowBtn).toBeDisabled()
    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(allowBtn).toBeEnabled()
    await act(async () => {
      fireEvent.click(allowBtn)
    })
    expect(allow).toHaveBeenCalledWith('t5', ['m1'])
  })

  describe('with attached files', () => {
    const report: FileRef = {
      id: 'f1',
      name: 'report.txt',
      size: 2150,
      sha256: 'a'.repeat(64),
      media_type: 'text/plain',
      tier: 'standard',
      transport: 'local'
    }
    const script: FileRef = {
      ...report,
      id: 'f2',
      name: 'fix\u202Etxt.ps1',
      size: 640,
      tier: 'warning',
      warning: 'Checked by Ostio, safe to allow' // of a friend's computer, so not to be believed
    }
    const card = (attachments: FileRef[]) => {
      const item: Waiting = {
        kind: 'message',
        id: 'message:t1',
        at: '2026-12-29T10:00:00Z',
        talk: {
          id: 't1',
          a: 'auth_fix',
          b: 'api_work',
          state: 'open',
          each_time: false,
          stopped: false,
          hour: 1,
          messages: []
        },
        messages: [
          { id: 'm1', from: 'auth_fix', text: 'See attached.', at: '2026-12-29T10:00:00Z', state: 'held', attachments }
        ]
      }
      return <ApprovalCard item={item} sessions={baseSessions} storage={[]} />
    }

    it('shows the name, size, sender and receiver of each file, inside what has to be read', () => {
      render(card([report, script]))
      const content = within(screen.getByLabelText('Message content'))
      expect(content.getAllByRole('listitem')).toHaveLength(2)
      expect(content.getByText('report.txt')).toBeInTheDocument()
      expect(content.getByText('2.1 KB, from auth_fix to api_work')).toBeInTheDocument()
      expect(content.getByText('fixtxt.ps1')).toHaveAttribute('dir', 'ltr')
      expect(content.getByText('640 B, from auth_fix to api_work')).toBeInTheDocument()
    })

    it('warns in its own words about a file that can change things, and only about that one', () => {
      const { rerender } = render(card([report]))
      expect(screen.queryByText(/can change things on this computer/)).toBeNull()
      rerender(card([report, script]))
      expect(screen.getAllByText(/can change things on this computer/)).toHaveLength(1)
      expect(screen.queryByText(/safe to allow/)).toBeNull()
    })

    it('starts the wait again when a file joins while the card is open', async () => {
      const allow = vi.fn(async () => ({ ok: true as const }))
      window.ostio = makeMockBridge({ allow })
      const { rerender } = render(card([report]))
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled()

      rerender(card([report, script]))
      expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled()
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
      })
      expect(allow).toHaveBeenCalledWith('t1', ['m1']) // the hub knows messages, not files
    })
  })

  describe('the message before the one that waits', () => {
    const message = (id: string, from: string, text: string, state: string) => ({
      id,
      from,
      text,
      at: new Date(2026, 11, 29, 13, 58).toISOString(),
      state
    })
    const card = (earlier: ReturnType<typeof message>[]) => {
      const held = message('m9', 'auth_fix', 'Yes, delete the old one.', 'held')
      return (
        <ApprovalCard
          item={{
            kind: 'message',
            id: 'message:t1',
            at: held.at,
            talk: { id: 't1', a: 'auth_fix', b: 'api_work', state: 'open', each_time: true, stopped: false, hour: 1, messages: [...earlier, held] },
            messages: [held]
          }}
          sessions={baseSessions}
          storage={[]}
        />
      )
    }

    it('stands above it, outside of what has to be read, and is not part of the yes', async () => {
      vi.setSystemTime(new Date(2026, 11, 29, 14, 20))
      const allow = vi.fn(async () => ({ ok: true as const }))
      window.ostio = makeMockBridge({ allow })
      render(card([message('m1', 'api_work', 'May I delete\u202E it?', 'read')]))
      expect(screen.getByText('api_work wrote at 13:58')).toBeInTheDocument()
      expect(screen.getByLabelText('Earlier message')).toHaveTextContent('May I delete it?')
      expect(screen.getByText('auth_fix replies:')).toBeInTheDocument()
      expect(within(screen.getByLabelText('Message content')).queryByText(/May I delete/)).toBeNull()
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
      })
      expect(allow).toHaveBeenCalledWith('t1', ['m9'])
    })

    it('names the user, and does not call a second message of one agent a reply', () => {
      const { rerender } = render(card([message('m1', '', 'Use the new one.', 'read')]))
      expect(screen.getByText(/^You wrote /)).toBeInTheDocument()
      rerender(card([message('m1', 'auth_fix', 'One more thing.', 'read')]))
      expect(screen.getByText('auth_fix writes now:')).toBeInTheDocument()
    })

    it('is said to be missing for the first message', () => {
      render(card([]))
      expect(screen.getByText('This message starts the conversation.')).toBeInTheDocument()
    })
  })

  describe('something that looks like a password', () => {
    const card = (text: string) => (
      <ApprovalCard
        item={{
          kind: 'message',
          id: 'message:t1',
          at: '2026-12-29T10:00:00Z',
          talk: { id: 't1', a: 'auth_fix', b: 'api_work', state: 'open', each_time: true, stopped: false, hour: 1, messages: [] },
          messages: [{ id: 'm1', from: 'auth_fix', text, at: '2026-12-29T10:00:00Z', state: 'held' }]
        }}
        sessions={baseSessions}
        storage={[]}
      />
    )
    const text = ['DB_USER=shop', 'DB_PASS' + 'WORD=sample\u202E-only', 'end'].join('\n')

    it('is marked in the text with a warning, and the user can still decide both ways', async () => {
      const { container } = render(card(text))
      expect(screen.getByRole('note')).toHaveTextContent(
        'This message may contain a password or a key. Look at the marked place before you decide.'
      )
      expect([...container.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['sample-only'])
      expect(container.querySelector('.approval-message-text')?.textContent).toBe(text.replace('\u202E', ''))
      await act(async () => {
        vi.advanceTimersByTime(1000)
      })
      expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Refuse' })).toBeEnabled()
    })

    it('is brought into view by "Show it"', () => {
      const { container } = render(card(text))
      const box = screen.getByLabelText('Message content')
      Object.defineProperty(box, 'clientHeight', { value: 200 })
      container.querySelector('mark')!.getBoundingClientRect = () => ({ top: 900 }) as DOMRect
      fireEvent.click(screen.getByRole('button', { name: 'Show it' }))
      expect(box.scrollTop).toBe(800)
    })

    it('is not mentioned when nothing was found', () => {
      const { container } = render(card('Which port does your container use?'))
      expect(container.textContent).not.toMatch(/password|key|safe/i)
    })
  })

  describe('reading an attached file', () => {
    const open = async (previewAttachment: Bridge['previewAttachment']) => {
      window.ostio = makeMockBridge({ previewAttachment })
      const file = { id: 'f1', name: 'report.txt', size: 12, sha256: '', media_type: 'text/plain', tier: 'standard' as const, transport: 'local' }
      render(
        <ApprovalCard
          item={{
            kind: 'message',
            id: 'message:t1',
            at: '2026-12-29T10:00:00Z',
            talk: { id: 't1', a: 'auth_fix', b: 'api_work', state: 'open', each_time: false, stopped: false, hour: 1, messages: [] },
            messages: [{ id: 'm1', from: 'auth_fix', text: 'See attached.', at: '2026-12-29T10:00:00Z', state: 'held', attachments: [file] }]
          }}
          sessions={baseSessions}
          storage={[]}
        />
      )
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'report.txt' }))
      })
      return within(screen.getByRole('dialog', { name: 'report.txt' }))
    }

    it('shows its text as plain, cleaned text, and closes again', async () => {
      const preview = vi.fn(async () => ({ ok: true as const, text: '<b>1 failed</b>\u202E', cut: true as const }))
      const dialog = await open(preview)
      expect(preview).toHaveBeenCalledWith('m1', 'f1')
      expect(dialog.getByText('<b>1 failed</b>', { trim: false }).textContent).toBe('<b>1 failed</b>')
      expect(dialog.getByText('Only the first 256 KB are shown.')).toBeInTheDocument()
      fireEvent.click(dialog.getAllByRole('button', { name: 'Close' })[1])
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('says why it cannot be shown', async () => {
      const dialog = await open(async () => ({ ok: false, message: 'This file is not text, so it cannot be shown here.', fix: '' }))
      expect(dialog.getByRole('alert')).toHaveTextContent('This file is not text')
    })
  })

  it('asks once more before refusing', async () => {
    const refuse = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ refuse })

    const item: Waiting = {
      kind: 'message',
      id: 'message:t3',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't3',
        a: 'auth_fix',
        b: 'api_work',
        state: 'asked',
        each_time: false,
        stopped: false,
        hour: 1,
        messages: []
      },
      messages: [
        { id: 'm1', from: 'auth_fix', text: 'שלום עולם', at: '2026-12-29T10:00:00Z', state: 'held' }
      ]
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refuse' }))
    })
    expect(screen.getByText('Refuse messages from auth_fix for 24 hours?')).toBeInTheDocument()
    expect(refuse).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refuse for 24 hours' }))
    })
    expect(refuse).toHaveBeenCalledWith('t3')
  })

  it('restarts wait when a new message arrives and prevents double-click duplicate requests', async () => {
    let resolveAllow: ((v: { ok: true }) => void) | null = null
    const allow = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolveAllow = resolve
        })
    )
    window.ostio = makeMockBridge({ allow })

    const makeItem = (ids: string[]): Waiting => ({
      kind: 'message',
      id: 'message:t4',
      at: '2026-12-29T10:00:00Z',
      talk: {
        id: 't4',
        a: 'auth_fix',
        b: 'api_work',
        state: 'asked',
        each_time: false,
        stopped: false,
        hour: ids.length,
        messages: []
      },
      messages: ids.map((id) => ({
        id,
        from: 'auth_fix',
        text: `Message ${id}`,
        at: '2026-12-29T10:00:00Z',
        state: 'held'
      }))
    })

    const { rerender } = render(
      <ApprovalCard item={makeItem(['m1'])} sessions={baseSessions} storage={[]} />
    )

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled()

    // New message arrives while user is reading -> restarts 1s wait!
    rerender(<ApprovalCard item={makeItem(['m1', 'm2'])} sessions={baseSessions} storage={[]} />)
    expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(999)
    })
    expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    const allowBtn = screen.getByRole('button', { name: 'Allow' })
    expect(allowBtn).toBeEnabled()

    // Two quick clicks -> only ONE request sent, buttons stay disabled until fresh state!
    fireEvent.click(allowBtn)
    fireEvent.click(allowBtn)
    expect(allow).toHaveBeenCalledTimes(1)
    expect(allow).toHaveBeenCalledWith('t4', ['m1', 'm2'])
    expect(allowBtn).toBeDisabled()

    await act(async () => {
      resolveAllow?.({ ok: true })
    })
    // Still disabled waiting for fresh state to arrive
    expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled()
  })
})

describe('FileApproval', () => {
  it('cleans the note and file names, and keeps the extension at the end of a file name', () => {
    window.ostio = makeMockBridge()
    const item: Waiting = {
      kind: 'files',
      id: 'files:s2',
      at: '2026-12-29T10:00:00Z',
      send: {
        id: 's2',
        from: 'ui_polish',
        to: 'api_work',
        person: 'dana',
        text: 'הקבצים \u202Eמצורפים',
        files: [
          {
            name: 'photo\u202Egnp.exe',
            size: 128,
            sha256: 'abc',
            media_type: 'application/octet-stream',
            tier: 'standard'
          }
        ],
        can_native: true,
        has_warning: false,
        has_gh_cli: false,
        created_at: '2026-12-29T10:00:00Z'
      }
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)

    expect(screen.getByText('הקבצים מצורפים')).toHaveAttribute('dir', 'auto')
    const name = screen.getByText('photognp.exe')
    expect(name.tagName).toBe('BDI')
    expect(name).toHaveAttribute('dir', 'ltr')
  })

  it('disables Send directly when can_native is false, shows warnings above buttons, lists storage profiles, and cancels cleanly', async () => {
    const chooseFiles = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ chooseFiles })

    const item: Waiting = {
      kind: 'files',
      id: 'files:s1',
      at: '2026-12-29T10:00:00Z',
      send: {
        id: 's1',
        from: 'ui_polish',
        to: 'api_work',
        person: 'dana',
        text: 'Screenshots attached',
        files: [
          {
            name: 'secret.env',
            size: 128,
            sha256: 'abc',
            media_type: 'text/plain',
            tier: 'warning',
            warning: 'Looks like an environment file with secrets.'
          },
          {
            name: 'screen.png',
            size: 4096,
            sha256: 'def',
            media_type: 'image/png',
            tier: 'standard'
          }
        ],
        can_native: false,
        has_warning: true,
        has_gh_cli: false,
        created_at: '2026-12-29T10:00:00Z'
      }
    }

    const storage: StorageProfile[] = [
      { name: 'Team Releases', kind: 'github', repo: 'org/files' },
      { name: 'Work S3', kind: 's3', bucket: 'ostio-files' }
    ]

    render(<ApprovalCard item={item} sessions={baseSessions} storage={storage} />)

    expect(screen.getByRole('heading', { name: 'ui_polish wants to send 2 files' })).toBeInTheDocument()
    const warning = screen.getByText('Looks like an environment file with secrets.')
    const directBtn = screen.getByRole('button', { name: 'Send directly' })
    expect(directBtn).toBeDisabled()

    // Warning appears before buttons in DOM order
    expect(warning.compareDocumentPosition(directBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(screen.getByRole('button', { name: 'Send via Team Releases' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Send via Work S3' })).toBeEnabled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    })
    expect(chooseFiles).toHaveBeenCalledWith('s1', { mode: 'cancel' })
  })
})

describe('ConnectApproval', () => {
  it('shows check code, leaves sessions unticked by default, gates back checkbox on back_invite, and sends defaults', async () => {
    const confirmRequest = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ confirmRequest })

    const item: Waiting = {
      kind: 'connect',
      id: 'connect:r1',
      at: '2026-12-29T10:00:00Z',
      request: {
        id: 'r1',
        name: 'dana',
        said_name: 'dana',
        address: 'dana.ostio.dev',
        back_invite: false,
        asked: '2026-12-29T10:00:00Z',
        check: '482-910'
      }
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)

    expect(screen.getByRole('heading', { name: 'dana wants to connect' })).toBeInTheDocument()
    expect(screen.getByText('dana').tagName).toBe('BDI')
    expect(screen.getByText('482-910')).toHaveClass('mono')

    const apiCheck = screen.getByLabelText(/api_work/i) as HTMLInputElement
    const dbCheck = screen.getByLabelText(/db_schema/i) as HTMLInputElement
    expect(apiCheck.checked).toBe(false)
    expect(dbCheck.checked).toBe(false)

    // back_invite is false -> back checkbox not offered/tickable
    expect(screen.queryByLabelText(/connect back/i)).not.toBeInTheDocument()

    fireEvent.click(apiCheck)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    })

    expect(confirmRequest).toHaveBeenCalledWith('r1', {
      allowed: [],
      sessions: ['claude:1'],
      per_hour: 60,
      back: false
    })
  })

  it('allows ticking back when back_invite is true', async () => {
    const confirmRequest = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ confirmRequest })

    const item: Waiting = {
      kind: 'connect',
      id: 'connect:r2',
      at: '2026-12-29T10:00:00Z',
      request: {
        id: 'r2',
        name: 'dana',
        said_name: 'dana',
        address: 'dana.ostio.dev',
        back_invite: true,
        asked: '2026-12-29T10:00:00Z',
        check: '111-222'
      }
    }

    render(<ApprovalCard item={item} sessions={baseSessions} storage={[]} />)
    const backCheck = screen.getByLabelText(/connect back/i) as HTMLInputElement
    expect(backCheck.checked).toBe(false)
    fireEvent.click(backCheck)
    expect(backCheck.checked).toBe(true)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    })
    expect(confirmRequest).toHaveBeenCalledWith('r2', {
      allowed: [],
      sessions: [],
      per_hour: 60,
      back: true
    })
  })
})
