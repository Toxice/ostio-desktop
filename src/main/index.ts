import { app, BrowserWindow, ipcMain } from 'electron'
import { createWindow } from './window'
import { defaultHubDir, EngineError, findEngine, startEngine } from './engine/find'
import { createClient, detectEngineCapabilities } from './engine/client'
import { createPoller } from './engine/poll'
import { registerIpcHandlers } from './ipc'
import { loadSettings, saveSettings } from './store'
import { createTerminalManager } from './terminals'
import type { Connection, EngineCapabilities, EngineState, TerminalInfo } from '../shared/types'

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
})

app.whenReady().then(() => {
  const hubDir = defaultHubDir()
  const client = createClient(hubDir)
  let mainWindow: BrowserWindow | null = null
  let capabilities: EngineCapabilities = { files: false, delivery: false }
  let lastError: { code: string; message: string; fix: string } | undefined

  const broadcastTerminals = (terminals: TerminalInfo[]) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('actum:terminals', terminals)
    }
  }

  const terminalManager = createTerminalManager({
    onData: (id, data) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('actum:terminal-data', id, data)
      }
    },
    onChange: broadcastTerminals
  })

  const broadcastState = (state: EngineState) => {
    terminalManager.updateSessions(state.sessions)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('actum:state', state)
    }
  }

  const broadcastConnection = (
    connection: Connection,
    error?: { code: string; message: string; fix: string }
  ) => {
    lastError = error
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('actum:connection', {
        connection,
        can: capabilities,
        error
      })
    }
  }

  const poller = createPoller({
    fetchState: () => client.call<EngineState>('GET', '/api/state'),
    isFocused: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()),
    onState: broadcastState,
    onConnection: broadcastConnection
  })

  const bootEngine = async () => {
    poller.setConnection('starting')
    capabilities = await detectEngineCapabilities()
    if (process.env['ACTUM_NO_AUTOSTART'] === '1') {
      if (!findEngine(hubDir)) {
        poller.setConnection('stopped', {
          code: 'engine_stopped',
          message: 'Actum is not running.',
          fix: 'Select Start again to launch Actum.'
        })
      }
      poller.start()
      return
    }

    try {
      if (!findEngine(hubDir)) {
        await startEngine(hubDir)
      }
      poller.start()
    } catch (err) {
      if (err instanceof EngineError) {
        poller.setConnection('stopped', {
          code: err.code,
          message: err.message,
          fix: err.fix
        })
      } else {
        poller.setConnection('stopped', {
          code: 'engine_start_failed',
          message: 'Actum is not running.',
          fix: 'Select Start again to launch Actum.'
        })
      }
    }
  }

  registerIpcHandlers({
    call: (method, path, body) => client.call(method, path, body),
    triggerNow: () => poller.triggerNow(),
    restart: async () => {
      poller.stop()
      poller.setConnection('starting')
      capabilities = await detectEngineCapabilities()
      await startEngine(hubDir)
      poller.start()
      await poller.triggerNow()
    },
    getSettings: () => loadSettings(),
    saveSettings: (patch) => saveSettings(patch),
    startTerminal: (req) => terminalManager.startTerminal(req),
    writeTerminal: (id, data) => terminalManager.writeTerminal(id, data),
    resizeTerminal: (id, cols, rows) => terminalManager.resizeTerminal(id, cols, rows),
    stopTerminal: (id) => terminalManager.stopTerminal(id),
    getTerminalBuffer: (id) => terminalManager.getBuffer(id),
    isKnownFolder: (folder) => {
      const target = folder.toLowerCase()
      const state = poller.getLastState()
      if (state?.sessions.some((s) => s.folder.toLowerCase() === target)) return true
      return terminalManager.listTerminals().some((t) => t.folder.toLowerCase() === target)
    }
  })

  ipcMain.on('actum:subscribe', (event) => {
    event.sender.send('actum:connection', {
      connection: poller.getConnection(),
      can: capabilities,
      error: lastError
    })
    event.sender.send('actum:terminals', terminalManager.listTerminals())
    const state = poller.getLastState()
    if (state) {
      event.sender.send('actum:state', state)
    }
  })

  mainWindow = createWindow()
  mainWindow.on('focus', () => {
    void poller.triggerNow()
  })
  mainWindow.on('blur', () => {
    poller.reschedule()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void bootEngine()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
      mainWindow.on('focus', () => {
        void poller.triggerNow()
      })
      mainWindow.on('closed', () => {
        mainWindow = null
      })
    }
  })

  app.on('before-quit', () => {
    poller.stop()
    void terminalManager.stopAll()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
