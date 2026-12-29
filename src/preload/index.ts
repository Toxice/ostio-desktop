import { contextBridge, ipcRenderer } from 'electron'
import type {
  Bridge,
  ConfirmRequestForm,
  Connection,
  DesktopSettings,
  EngineCapabilities,
  EngineState,
  SendChoice,
  StartTerminalRequest,
  TerminalInfo
} from '../shared/types'

const bridge: Bridge = {
  onState(cb) {
    const listener = (_event: Electron.IpcRendererEvent, state: EngineState) => {
      cb(state)
    }
    ipcRenderer.on('actum:state', listener)
    ipcRenderer.send('actum:subscribe')
    return () => {
      ipcRenderer.removeListener('actum:state', listener)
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
    ipcRenderer.on('actum:connection', listener)
    ipcRenderer.send('actum:subscribe')
    return () => {
      ipcRenderer.removeListener('actum:connection', listener)
    }
  },

  restartEngine: () => ipcRenderer.invoke('actum:restartEngine'),
  allow: (talk: string, seen: string[]) => ipcRenderer.invoke('actum:allow', talk, seen),
  allowEach: (talk: string, seen: string[]) => ipcRenderer.invoke('actum:allowEach', talk, seen),
  refuse: (talk: string) => ipcRenderer.invoke('actum:refuse', talk),
  pause: (talk: string) => ipcRenderer.invoke('actum:pause', talk),
  goOn: (talk: string) => ipcRenderer.invoke('actum:goOn', talk),
  setAfterTurn: (talk: string, on: boolean) => ipcRenderer.invoke('actum:setAfterTurn', talk, on),
  write: (talk: string, text: string) => ipcRenderer.invoke('actum:write', talk, text),
  chooseFiles: (id: string, choice: SendChoice) => ipcRenderer.invoke('actum:chooseFiles', id, choice),
  confirmRequest: (id: string, form: ConfirmRequestForm) =>
    ipcRenderer.invoke('actum:confirmRequest', id, form),
  refuseRequest: (id: string) => ipcRenderer.invoke('actum:refuseRequest', id),
  getSettings: () => ipcRenderer.invoke('actum:getSettings'),
  saveSettings: (patch: Partial<DesktopSettings>) => ipcRenderer.invoke('actum:saveSettings', patch),
  availableAgents: () => ipcRenderer.invoke('actum:availableAgents'),
  startTerminal: (req: StartTerminalRequest) => ipcRenderer.invoke('actum:startTerminal', req),
  writeTerminal: (id: string, data: string) => ipcRenderer.invoke('actum:writeTerminal', id, data),
  resizeTerminal: (id: string, cols: number, rows: number) =>
    ipcRenderer.invoke('actum:resizeTerminal', id, cols, rows),
  stopTerminal: (id: string) => ipcRenderer.invoke('actum:stopTerminal', id),
  getTerminalBuffer: (id: string) => ipcRenderer.invoke('actum:getTerminalBuffer', id),
  onTerminals(cb) {
    const listener = (_event: Electron.IpcRendererEvent, terminals: TerminalInfo[]) => {
      cb(terminals)
    }
    ipcRenderer.on('actum:terminals', listener)
    ipcRenderer.send('actum:subscribe')
    return () => {
      ipcRenderer.removeListener('actum:terminals', listener)
    }
  },
  onTerminalData(cb) {
    const listener = (_event: Electron.IpcRendererEvent, id: string, data: string) => {
      cb(id, data)
    }
    ipcRenderer.on('actum:terminal-data', listener)
    return () => {
      ipcRenderer.removeListener('actum:terminal-data', listener)
    }
  },
  pickFolder: () => ipcRenderer.invoke('actum:pickFolder'),
  openExternalTerminal: (folder: string) => ipcRenderer.invoke('actum:openExternalTerminal', folder),
  openExternalUrl: (url: string) => ipcRenderer.invoke('actum:openExternalUrl', url),
  onOpenWaiting(cb) {
    const listener = (_event: Electron.IpcRendererEvent, waitingId: string) => {
      cb(waitingId)
    }
    ipcRenderer.on('actum:open-waiting', listener)
    return () => {
      ipcRenderer.removeListener('actum:open-waiting', listener)
    }
  },
  gitChanges: (folder: string) => ipcRenderer.invoke('actum:gitChanges', folder),
  gitFileDiff: (folder: string, path: string) => ipcRenderer.invoke('actum:gitFileDiff', folder, path),
  showSessionMenu: (opts: { id: string; pinned: boolean; folder: string }) =>
    ipcRenderer.invoke('actum:showSessionMenu', opts)
}

contextBridge.exposeInMainWorld('actum', bridge)
