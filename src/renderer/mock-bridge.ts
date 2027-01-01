import { vi } from 'vitest'
import type { Bridge, DesktopSettings } from '../shared/types'

const settings = (): DesktopSettings => ({
  theme: 'system',
  notifications: true,
  terminalAlwaysDark: false,
  closeTo: 'tray',
  zoom: 1,
  sidebarWidth: 260,
  sidebarCollapsed: false,
  pins: [],
  readPositions: {}
})

/** For tests only: every method of the bridge, each with a quiet answer. */
export function makeMockBridge(overrides: Partial<Bridge> = {}): Bridge {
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
    takeBack: vi.fn(async () => ({ ok: true as const })),
    askEachTime: vi.fn(async () => ({ ok: true as const })),
    write: vi.fn(async () => ({ ok: true as const })),
    setHold: vi.fn(async () => ({ ok: true as const })),
    chooseFiles: vi.fn(async () => ({ ok: true as const })),
    confirmRequest: vi.fn(async () => ({ ok: true as const })),
    refuseRequest: vi.fn(async () => ({ ok: true as const })),
    getSettings: vi.fn(async () => settings()),
    saveSettings: vi.fn(async () => settings()),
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
