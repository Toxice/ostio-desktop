import { BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { Method } from './engine/client'
import type { createAgentSetup } from './engine/setup'
import { EngineError } from './engine/find'
import { detectAvailableAgents } from './terminals'
import { refreshPath } from './path'
import { previewText } from './preview'
import { withFolders } from './sessions'
import { changes as gitChanges, fileDiff as gitFileDiff } from './git'
import type {
  ActionResult,
  AgentOption,
  CloseTarget,
  ConfirmRequestForm,
  DesktopSettings,
  EngineState,
  GitChangesResult,
  PreviewResult,
  SendChoice,
  SessionMenuOptions,
  SetupResult,
  StartTerminalRequest,
  TerminalInfo
} from '../shared/types'

export const BRIDGE_METHODS = [
  'restartEngine',
  'allow',
  'allowEach',
  'refuse',
  'pause',
  'goOn',
  'setAfterTurn',
  'takeBack',
  'askEachTime',
  'write',
  'setHold',
  'previewAttachment',
  'chooseFiles',
  'confirmRequest',
  'refuseRequest',
  'getSettings',
  'saveSettings',
  'lastSessions',
  'availableAgents',
  'agentLinks',
  'connectAgent',
  'disconnectAgent',
  'startTerminal',
  'writeTerminal',
  'resizeTerminal',
  'closeSession',
  'getTerminalBuffer',
  'pickFolder',
  'openExternalTerminal',
  'openExternalUrl',
  'gitChanges',
  'gitFileDiff',
  'showSessionMenu'
] as const

const SAFE_ID_RE = /^[A-Za-z0-9._:@-]+$/
const VALID_FILE_MODES = new Set(['native', 'github', 's3', 'cancel'])

function isSafeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 256 &&
    SAFE_ID_RE.test(value) &&
    !value.includes('..')
  )
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0)
}

function invalidArg(message: string): ActionResult {
  return { ok: false, message, fix: 'Refresh and try again.' }
}

function toActionError(err: unknown): ActionResult {
  if (err instanceof EngineError) {
    return { ok: false, message: err.message, fix: err.fix }
  }
  return {
    ok: false,
    message: err instanceof Error ? err.message : 'Action failed.',
    fix: 'Check that the Ostio hub is running and try again.'
  }
}

export interface BridgeDeps {
  call: <T = unknown>(method: Method, path: string, body?: unknown) => Promise<T>
  triggerNow: () => Promise<void>
  restart: () => Promise<void>
  getState?: () => EngineState | null
  getSettings?: () => DesktopSettings
  saveSettings?: (patch: Partial<DesktopSettings>) => DesktopSettings
  startTerminal?: (req: StartTerminalRequest) => Promise<TerminalInfo>
  writeTerminal?: (id: string, data: string) => void
  resizeTerminal?: (id: string, cols: number, rows: number) => void
  closeTerminal?: (id: string) => Promise<void>
  getTerminalBuffer?: (id: string) => string
  isKnownFolder?: (folder: string) => boolean
  agentSetup?: ReturnType<typeof createAgentSetup>
}

export interface BridgeHandlers {
  restartEngine: () => Promise<ActionResult>
  allow: (talk: string, seen: string[]) => Promise<ActionResult>
  allowEach: (talk: string, seen: string[]) => Promise<ActionResult>
  refuse: (talk: string) => Promise<ActionResult>
  pause: (talk: string) => Promise<ActionResult>
  goOn: (talk: string) => Promise<ActionResult>
  setAfterTurn: (talk: string, on: boolean) => Promise<ActionResult>
  takeBack: (talk: string) => Promise<ActionResult>
  askEachTime: (talk: string, on: boolean) => Promise<ActionResult>
  write: (talk: string, text: string) => Promise<ActionResult>
  setHold: (on: boolean) => Promise<ActionResult>
  previewAttachment: (messageId: string, attachmentId: string) => Promise<PreviewResult>
  chooseFiles: (id: string, choice: SendChoice) => Promise<ActionResult>
  confirmRequest: (id: string, form: ConfirmRequestForm) => Promise<ActionResult>
  refuseRequest: (id: string) => Promise<ActionResult>
  closeSession: (target: CloseTarget) => Promise<ActionResult>
}

export function createBridgeHandlers(deps: BridgeDeps): BridgeHandlers {
  const runPost = async (path: string, body?: unknown): Promise<ActionResult> => {
    try {
      await deps.call('POST', path, body)
      await deps.triggerNow()
      return { ok: true }
    } catch (err) {
      return toActionError(err)
    }
  }

  return {
    async restartEngine(): Promise<ActionResult> {
      try {
        await deps.restart()
        return { ok: true }
      } catch (err) {
        return toActionError(err)
      }
    },

    async allow(talk: string, seen: string[]): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      if (!isStringArray(seen) || seen.length === 0) {
        return invalidArg('Select at least one message to allow.')
      }
      return runPost(`/api/talks/${encodeURIComponent(talk)}/allow`, { seen })
    },

    async allowEach(talk: string, seen: string[]): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      if (!isStringArray(seen) || seen.length === 0) {
        return invalidArg('Select at least one message to allow.')
      }
      return runPost(`/api/talks/${encodeURIComponent(talk)}/each`, { seen })
    },

    async refuse(talk: string): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/refuse`, {})
    },

    async pause(talk: string): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/pause`, {})
    },

    async goOn(talk: string): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/go_on`, {})
    },

    async setAfterTurn(talk: string, on: boolean): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      if (typeof on !== 'boolean') return invalidArg('Invalid delivery setting.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/delivery`, {
        after_turn_only: on
      })
    },

    async takeBack(talk: string): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/take_back`, {})
    },

    async askEachTime(talk: string, on: boolean): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      if (typeof on !== 'boolean') return invalidArg('Invalid setting.')
      return runPost(`/api/talks/${encodeURIComponent(talk)}/ask`, { each_time: on })
    },

    async write(talk: string, text: string): Promise<ActionResult> {
      if (!isSafeId(talk)) return invalidArg('Invalid conversation identifier.')
      if (typeof text !== 'string' || text.trim().length === 0) {
        return invalidArg('Enter a message before sending.')
      }
      return runPost(`/api/talks/${encodeURIComponent(talk)}/write`, { text })
    },

    async setHold(on: boolean): Promise<ActionResult> {
      if (typeof on !== 'boolean') return invalidArg('Invalid hold setting.')
      return runPost('/api/hold', { on })
    },

    // The window names ids only; the path comes from the hub.
    async previewAttachment(messageId: string, attachmentId: string): Promise<PreviewResult> {
      const file = deps
        .getState?.()
        ?.talks.flatMap((t) => t.messages)
        .find((m) => m.state === 'held' && m.id === messageId)
        ?.attachments?.find((a) => a.id === attachmentId)
      if (!file) return { ok: false, message: 'This file is not in a waiting message.', fix: '' }
      if (!file.local_path) {
        return {
          ok: false,
          message: 'This file is still on the other computer.',
          fix: 'It comes to this computer only after you allow the message.'
        }
      }
      return previewText(file.local_path)
    },

    async chooseFiles(id: string, choice: SendChoice): Promise<ActionResult> {
      if (!isSafeId(id)) return invalidArg('Invalid file request identifier.')
      if (!choice || typeof choice !== 'object' || !VALID_FILE_MODES.has(choice.mode)) {
        return invalidArg('Invalid file transfer choice.')
      }
      const payload: SendChoice = { mode: choice.mode }
      if (typeof choice.profile === 'string' && choice.profile.length > 0) {
        payload.profile = choice.profile
      }
      if (typeof choice.remember === 'boolean') {
        payload.remember = choice.remember
      }
      return runPost(`/api/files/pending/${encodeURIComponent(id)}/choose`, payload)
    },

    async confirmRequest(id: string, form: ConfirmRequestForm): Promise<ActionResult> {
      if (!isSafeId(id)) return invalidArg('Invalid connection request identifier.')
      if (
        !form ||
        typeof form !== 'object' ||
        !Array.isArray(form.allowed) ||
        !form.allowed.every((a) => typeof a === 'string') ||
        !Array.isArray(form.sessions) ||
        !form.sessions.every((s) => typeof s === 'string') ||
        typeof form.per_hour !== 'number' ||
        !Number.isFinite(form.per_hour) ||
        form.per_hour < 0 ||
        typeof form.back !== 'boolean'
      ) {
        return invalidArg('Invalid connection confirmation form.')
      }
      return runPost(`/api/requests/${encodeURIComponent(id)}/confirm`, {
        allowed: form.allowed,
        sessions: form.sessions,
        per_hour: Math.floor(form.per_hour),
        back: form.back
      })
    },

    async refuseRequest(id: string): Promise<ActionResult> {
      if (!isSafeId(id)) return invalidArg('Invalid connection request identifier.')
      return runPost(`/api/requests/${encodeURIComponent(id)}/refuse`)
    },

    async closeSession(target: CloseTarget): Promise<ActionResult> {
      const { terminalId, sessionId } = target ?? {}
      if (
        (terminalId === undefined && sessionId === undefined) ||
        (terminalId !== undefined && !isSafeId(terminalId)) ||
        (sessionId !== undefined && !isSafeId(sessionId))
      ) {
        return invalidArg('Invalid session identifier.')
      }
      try {
        // The terminal first: the hooks of a running agent still write to the hub.
        if (terminalId) await deps.closeTerminal?.(terminalId)
      } catch (err) {
        return toActionError(err)
      }
      if (!sessionId) return { ok: true }
      try {
        await deps.call('DELETE', `/api/sessions/${encodeURIComponent(sessionId)}`)
      } catch (err) {
        if (!(err instanceof EngineError && err.code === 'not_shared')) {
          return terminalId
            ? {
                ok: false,
                message: 'The session is closed, but it is still shared in Ostio.',
                fix: 'Start the hub again, then select Stop sharing.'
              }
            : toActionError(err)
        }
      }
      await deps.triggerNow()
      return { ok: true }
    }
  }
}

export function registerIpcHandlers(deps: BridgeDeps): BridgeHandlers {
  const handlers = createBridgeHandlers(deps)

  ipcMain.handle('ostio:restartEngine', () => handlers.restartEngine())
  ipcMain.handle('ostio:allow', (_e, talk: string, seen: string[]) => handlers.allow(talk, seen))
  ipcMain.handle('ostio:allowEach', (_e, talk: string, seen: string[]) =>
    handlers.allowEach(talk, seen)
  )
  ipcMain.handle('ostio:refuse', (_e, talk: string) => handlers.refuse(talk))
  ipcMain.handle('ostio:pause', (_e, talk: string) => handlers.pause(talk))
  ipcMain.handle('ostio:goOn', (_e, talk: string) => handlers.goOn(talk))
  ipcMain.handle('ostio:setAfterTurn', (_e, talk: string, on: boolean) =>
    handlers.setAfterTurn(talk, on)
  )
  ipcMain.handle('ostio:takeBack', (_e, talk: string) => handlers.takeBack(talk))
  ipcMain.handle('ostio:askEachTime', (_e, talk: string, on: boolean) =>
    handlers.askEachTime(talk, on)
  )
  ipcMain.handle('ostio:write', (_e, talk: string, text: string) => handlers.write(talk, text))
  ipcMain.handle('ostio:setHold', (_e, on: boolean) => handlers.setHold(on))
  ipcMain.handle('ostio:previewAttachment', (_e, messageId: string, attachmentId: string) =>
    handlers.previewAttachment(messageId, attachmentId)
  )
  ipcMain.handle('ostio:chooseFiles', (_e, id: string, choice: SendChoice) =>
    handlers.chooseFiles(id, choice)
  )
  ipcMain.handle('ostio:confirmRequest', (_e, id: string, form: ConfirmRequestForm) =>
    handlers.confirmRequest(id, form)
  )
  ipcMain.handle('ostio:refuseRequest', (_e, id: string) => handlers.refuseRequest(id))

  ipcMain.handle('ostio:getSettings', () => {
    if (!deps.getSettings) {
      return {
        theme: 'system',
        notifications: true,
        terminalAlwaysDark: false,
        closeTo: 'tray',
        zoom: 1,
        sidebarWidth: 260,
        sidebarCollapsed: false,
        pins: [],
        readPositions: {}
      } satisfies DesktopSettings
    }
    return deps.getSettings()
  })

  ipcMain.handle('ostio:saveSettings', (_e, patch: Partial<DesktopSettings>) => {
    if (!deps.saveSettings) {
      return {
        theme: 'system',
        notifications: true,
        terminalAlwaysDark: false,
        closeTo: 'tray',
        zoom: 1,
        sidebarWidth: 260,
        sidebarCollapsed: false,
        pins: [],
        readPositions: {}
      } satisfies DesktopSettings
    }
    return deps.saveSettings(patch && typeof patch === 'object' ? patch : {})
  })

  ipcMain.handle('ostio:lastSessions', () => withFolders(deps.getSettings?.().lastSessions ?? []))

  ipcMain.handle('ostio:availableAgents', (): AgentOption[] => {
    refreshPath()
    return detectAvailableAgents()
  })

  const noSetup: SetupResult = { ok: false, message: 'Unknown agent.', fix: '', output: '' }
  ipcMain.handle('ostio:agentLinks', () => deps.agentSetup?.links() ?? null)
  ipcMain.handle('ostio:connectAgent', (_e, id: string) => deps.agentSetup?.connect(id) ?? noSetup)
  ipcMain.handle(
    'ostio:disconnectAgent',
    (_e, id: string) => deps.agentSetup?.disconnect(id) ?? noSetup
  )

  ipcMain.handle(
    'ostio:startTerminal',
    async (
      _e,
      req: StartTerminalRequest
    ): Promise<{ ok: true; terminal: TerminalInfo } | { ok: false; message: string; fix: string }> => {
      if (
        !deps.startTerminal ||
        !req ||
        typeof req !== 'object' ||
        typeof req.name !== 'string' ||
        typeof req.agentId !== 'string' ||
        typeof req.folder !== 'string'
      ) {
        return { ok: false, message: 'Invalid session request.', fix: 'Fill in agent, folder, and name.' }
      }
      try {
        const terminal = await deps.startTerminal({
          name: req.name,
          agentId: req.agentId,
          folder: req.folder,
          ...(req.worktree && typeof req.worktree.branch === 'string'
            ? { worktree: { branch: req.worktree.branch } }
            : {})
        })
        return { ok: true, terminal }
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Could not start session.',
          fix: 'Check that the folder exists and the agent command is installed.'
        }
      }
    }
  )

  ipcMain.handle('ostio:writeTerminal', (_e, id: string, data: string): ActionResult => {
    if (!deps.writeTerminal || !isSafeId(id) || typeof data !== 'string') {
      return invalidArg('Invalid terminal write request.')
    }
    try {
      deps.writeTerminal(id, data)
      return { ok: true }
    } catch (err) {
      return toActionError(err)
    }
  })

  ipcMain.handle(
    'ostio:resizeTerminal',
    (_e, id: string, cols: number, rows: number): ActionResult => {
      if (
        !deps.resizeTerminal ||
        !isSafeId(id) ||
        typeof cols !== 'number' ||
        typeof rows !== 'number' ||
        !Number.isFinite(cols) ||
        !Number.isFinite(rows)
      ) {
        return invalidArg('Invalid terminal resize request.')
      }
      deps.resizeTerminal(id, cols, rows)
      return { ok: true }
    }
  )

  ipcMain.handle('ostio:closeSession', (_e, target: CloseTarget) => handlers.closeSession(target))

  ipcMain.handle('ostio:getTerminalBuffer', (_e, id: string): string => {
    if (!deps.getTerminalBuffer || !isSafeId(id)) return ''
    return deps.getTerminalBuffer(id)
  })

  ipcMain.handle('ostio:pickFolder', async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })

  ipcMain.handle('ostio:openExternalTerminal', (_e, folder: string): ActionResult => {
    if (typeof folder !== 'string' || !folder.trim() || !existsSync(folder)) {
      return { ok: false, message: 'Folder does not exist.', fix: '' }
    }
    if (deps.isKnownFolder && !deps.isKnownFolder(folder)) {
      return { ok: false, message: 'Unknown session folder.', fix: '' }
    }
    try {
      if (process.platform === 'win32') {
        const child = spawn('cmd.exe', ['/c', 'start', '""', 'powershell.exe', '-NoExit'], {
          cwd: folder,
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        })
        child.unref()
      } else if (process.platform === 'darwin') {
        const child = spawn('open', ['-a', 'Terminal', folder], { detached: true, stdio: 'ignore' })
        child.unref()
      } else {
        const child = spawn('x-terminal-emulator', [], {
          cwd: folder,
          detached: true,
          stdio: 'ignore'
        })
        child.unref()
      }
      return { ok: true }
    } catch (err) {
      return toActionError(err)
    }
  })

  ipcMain.handle('ostio:openExternalUrl', async (_e, rawUrl: string): Promise<ActionResult> => {
    if (typeof rawUrl !== 'string') return invalidArg('Invalid URL.')
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, message: 'Only http and https links can be opened.', fix: '' }
      }
      await shell.openExternal(parsed.toString())
      return { ok: true }
    } catch {
      return invalidArg('Invalid URL.')
    }
  })

  ipcMain.handle(
    'ostio:gitChanges',
    async (_e, folder: string): Promise<GitChangesResult> => {
      if (typeof folder !== 'string' || !folder.trim()) {
        return { kind: 'missing' }
      }
      if (deps.isKnownFolder && !deps.isKnownFolder(folder)) {
        return { kind: 'error', message: 'Unknown session folder.' }
      }
      return gitChanges(folder)
    }
  )

  ipcMain.handle(
    'ostio:gitFileDiff',
    async (_e, folder: string, filePath: string): Promise<string> => {
      if (typeof folder !== 'string' || typeof filePath !== 'string' || !folder.trim()) {
        return ''
      }
      if (deps.isKnownFolder && !deps.isKnownFolder(folder)) {
        return ''
      }
      return gitFileDiff(folder, filePath)
    }
  )

  ipcMain.handle(
    'ostio:showSessionMenu',
    async (
      event,
      opts: SessionMenuOptions
    ): Promise<string | null> => {
      if (!opts || typeof opts !== 'object' || typeof opts.id !== 'string') return null
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return null

      return new Promise<string | null>((resolveChoice) => {
        let settled = false
        const pick = (action: string | null) => {
          if (settled) return
          settled = true
          resolveChoice(action)
        }
        const menu = Menu.buildFromTemplate([
          { label: opts.pinned ? 'Unpin session' : 'Pin to top', click: () => pick('toggle-pin') },
          { type: 'separator' },
          { label: 'Messages', click: () => pick('tab-messages') },
          { label: 'Terminal', click: () => pick('tab-terminal') },
          { label: 'Diff', click: () => pick('tab-diff') },
          ...(opts.folder
            ? [
                { type: 'separator' as const },
                { label: 'Open terminal in folder', click: () => pick('open-folder-terminal') }
              ]
            : []),
          ...(opts.close === 'Close session' || opts.close === 'Stop sharing'
            ? [{ type: 'separator' as const }, { label: opts.close, click: () => pick('close') }]
            : [])
        ])
        menu.popup({ window: win, callback: () => pick(null) })
      })
    }
  )

  return handlers
}
