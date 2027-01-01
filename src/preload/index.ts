import { contextBridge, ipcRenderer } from 'electron'
import type {
  Bridge,
  CloseTarget,
  ConfirmRequestForm,
  Connection,
  DesktopSettings,
  EngineCapabilities,
  EngineState,
  SendChoice,
  SessionMenuOptions,
  StartTerminalRequest,
  TerminalInfo
} from '../shared/types'

const bridge: Bridge = {
  onState(cb) {
    const listener = (_event: Electron.IpcRendererEvent, state: EngineState) => {
      cb(state)
    }
    ipcRenderer.on('ostio:state', listener)
    ipcRenderer.send('ostio:subscribe')
    return () => {
      ipcRenderer.removeListener('ostio:state', listener)
    }
  },

  onConnection(cb) {
    const listener = (
      _event: Electron.IpcRendererEvent,
      info: {
        connection: Connection
        can: EngineCapabilities
        error?: { code: string; message: string; fix: string }
      }
    ) => {
      cb(info)
    }
    ipcRenderer.on('ostio:connection', listener)
    ipcRenderer.send('ostio:subscribe')
    return () => {
      ipcRenderer.removeListener('ostio:connection', listener)
    }
  },

  restartEngine: () => ipcRenderer.invoke('ostio:restartEngine'),
  allow: (talk: string, seen: string[]) => ipcRenderer.invoke('ostio:allow', talk, seen),
  allowEach: (talk: string, seen: string[]) => ipcRenderer.invoke('ostio:allowEach', talk, seen),
  refuse: (talk: string) => ipcRenderer.invoke('ostio:refuse', talk),
  pause: (talk: string) => ipcRenderer.invoke('ostio:pause', talk),
  goOn: (talk: string) => ipcRenderer.invoke('ostio:goOn', talk),
  setAfterTurn: (talk: string, on: boolean) => ipcRenderer.invoke('ostio:setAfterTurn', talk, on),
  takeBack: (talk: string) => ipcRenderer.invoke('ostio:takeBack', talk),
  askEachTime: (talk: string, on: boolean) => ipcRenderer.invoke('ostio:askEachTime', talk, on),
  write: (talk: string, text: string) => ipcRenderer.invoke('ostio:write', talk, text),
  setHold: (on: boolean) => ipcRenderer.invoke('ostio:setHold', on),
  previewAttachment: (messageId: string, attachmentId: string) =>
    ipcRenderer.invoke('ostio:previewAttachment', messageId, attachmentId),
  chooseFiles: (id: string, choice: SendChoice) => ipcRenderer.invoke('ostio:chooseFiles', id, choice),
  confirmRequest: (id: string, form: ConfirmRequestForm) =>
    ipcRenderer.invoke('ostio:confirmRequest', id, form),
  refuseRequest: (id: string) => ipcRenderer.invoke('ostio:refuseRequest', id),
  getSettings: () => ipcRenderer.invoke('ostio:getSettings'),
  saveSettings: (patch: Partial<DesktopSettings>) => ipcRenderer.invoke('ostio:saveSettings', patch),
  lastSessions: () => ipcRenderer.invoke('ostio:lastSessions'),
  availableAgents: () => ipcRenderer.invoke('ostio:availableAgents'),
  agentLinks: () => ipcRenderer.invoke('ostio:agentLinks'),
  connectAgent: (id: string) => ipcRenderer.invoke('ostio:connectAgent', id),
  disconnectAgent: (id: string) => ipcRenderer.invoke('ostio:disconnectAgent', id),
  startTerminal: (req: StartTerminalRequest) => ipcRenderer.invoke('ostio:startTerminal', req),
  writeTerminal: (id: string, data: string) => ipcRenderer.invoke('ostio:writeTerminal', id, data),
  resizeTerminal: (id: string, cols: number, rows: number) =>
    ipcRenderer.invoke('ostio:resizeTerminal', id, cols, rows),
  closeSession: (target: CloseTarget) => ipcRenderer.invoke('ostio:closeSession', target),
  getTerminalBuffer: (id: string) => ipcRenderer.invoke('ostio:getTerminalBuffer', id),
  onTerminals(cb) {
    const listener = (_event: Electron.IpcRendererEvent, terminals: TerminalInfo[]) => {
      cb(terminals)
    }
    ipcRenderer.on('ostio:terminals', listener)
    ipcRenderer.send('ostio:subscribe')
    return () => {
      ipcRenderer.removeListener('ostio:terminals', listener)
    }
  },
  onTerminalData(cb) {
    const listener = (_event: Electron.IpcRendererEvent, id: string, data: string) => {
      cb(id, data)
    }
    ipcRenderer.on('ostio:terminal-data', listener)
    return () => {
      ipcRenderer.removeListener('ostio:terminal-data', listener)
    }
  },
  pickFolder: () => ipcRenderer.invoke('ostio:pickFolder'),
  openExternalTerminal: (folder: string) => ipcRenderer.invoke('ostio:openExternalTerminal', folder),
  openExternalUrl: (url: string) => ipcRenderer.invoke('ostio:openExternalUrl', url),
  onOpenWaiting(cb) {
    const listener = (_event: Electron.IpcRendererEvent, waitingId: string) => {
      cb(waitingId)
    }
    ipcRenderer.on('ostio:open-waiting', listener)
    return () => {
      ipcRenderer.removeListener('ostio:open-waiting', listener)
    }
  },
  gitChanges: (folder: string) => ipcRenderer.invoke('ostio:gitChanges', folder),
  gitFileDiff: (folder: string, path: string) => ipcRenderer.invoke('ostio:gitFileDiff', folder, path),
  showSessionMenu: (opts: SessionMenuOptions) =>
    ipcRenderer.invoke('ostio:showSessionMenu', opts)
}

contextBridge.exposeInMainWorld('ostio', bridge)
