import { contextBridge, ipcRenderer } from 'electron'
import type {
  Bridge,
  ConfirmRequestForm,
  Connection,
  DesktopSettings,
  EngineCapabilities,
  EngineState,
  SendChoice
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
  saveSettings: (patch: Partial<DesktopSettings>) => ipcRenderer.invoke('actum:saveSettings', patch)
}

contextBridge.exposeInMainWorld('actum', bridge)
