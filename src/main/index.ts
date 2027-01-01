import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { applyWindowAppearance, createWindow } from './window'
import { defaultHubDir, EngineError, findEngine, startEngine } from './engine/find'
import { createClient, detectEngineCapabilities } from './engine/client'
import { createPoller } from './engine/poll'
import { createAgentSetup } from './engine/setup'
import { registerIpcHandlers } from './ipc'
import { loadSettings, saveSettings } from './store'
import { rememberSessions } from './sessions'
import { createTerminalManager } from './terminals'
import { createNotifier, decideWindowCloseAction } from './notify'
import { createAppTray } from './tray'
import { waitingItems } from '../shared/waiting'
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
  let isQuitting = false

  const resourcesDir = app.isPackaged
    ? join(process.resourcesPath, 'resources')
    : join(__dirname, '../../resources')

  const showMainWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      attachWindow(createWindow(resourcesDir))
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }

  const remember = rememberSessions((lastSessions) => saveSettings({ lastSessions }))
  const broadcastTerminals = (terminals: TerminalInfo[]) => {
    remember(terminals)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ostio:terminals', terminals)
    }
  }

  const terminalManager = createTerminalManager({
    onData: (id, data) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ostio:terminal-data', id, data)
      }
    },
    onChange: broadcastTerminals
  })

  const confirmAndQuit = async () => {
    if (isQuitting) return
    const runningCount = terminalManager.listTerminals().filter((t) => t.state === 'running').length
    if (runningCount > 0) {
      const boxOptions: Electron.MessageBoxOptions = {
        type: 'question',
        title: 'Quit Ostio',
        message: 'Quit Ostio?',
        detail:
          runningCount === 1
            ? 'Quitting will stop 1 running terminal started in Ostio. External shared sessions will keep running.'
            : `Quitting will stop ${runningCount} running terminals started in Ostio. External shared sessions will keep running.`,
        buttons: ['Cancel', 'Quit'],
        defaultId: 0,
        cancelId: 0
      }
      const choice =
        mainWindow && !mainWindow.isDestroyed()
          ? await dialog.showMessageBox(mainWindow, boxOptions)
          : await dialog.showMessageBox(boxOptions)
      if (choice.response !== 1) return
    }
    isQuitting = true
    poller.stop()
    await terminalManager.stopAll()
    tray.destroy()
    app.quit()
  }

  const tray = createAppTray({
    resourcesDir,
    onShow: showMainWindow,
    onQuit: () => {
      void confirmAndQuit()
    }
  })

  const notifier = createNotifier({
    isFocused: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()),
    isEnabled: () => loadSettings().notifications,
    onClick: (item) => {
      showMainWindow()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ostio:open-waiting', item.id)
      }
    }
  })

  const broadcastState = (state: EngineState) => {
    terminalManager.updateSessions(state.sessions)
    const waiting = waitingItems(state, capabilities)
    tray.updateWaitingCount(waiting.length)
    notifier.update(waiting)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ostio:state', state)
    }
  }

  const broadcastConnection = (
    connection: Connection,
    error?: { code: string; message: string; fix: string }
  ) => {
    lastError = error
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ostio:connection', {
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

  const attachWindow = (win: BrowserWindow) => {
    mainWindow = win
    win.on('focus', () => {
      void poller.triggerNow()
    })
    win.on('blur', () => {
      poller.reschedule()
    })
    win.on('close', (event) => {
      if (isQuitting) return
      const settings = loadSettings()
      const action = decideWindowCloseAction({
        hasRunningTerminals: terminalManager.hasRunning(),
        trayAvailable: tray.isAvailable(),
        closeTo: settings.closeTo
      })
      if (action === 'hide') {
        event.preventDefault()
        win.hide()
        return
      }
      if (action === 'confirm-quit') {
        event.preventDefault()
        void confirmAndQuit()
      }
    })
    win.on('closed', () => {
      if (mainWindow === win) mainWindow = null
    })
  }

  const bootEngine = async () => {
    poller.setConnection('starting')
    capabilities = await detectEngineCapabilities()
    if (process.env['OSTIO_NO_AUTOSTART'] === '1') {
      if (!findEngine(hubDir)) {
        poller.setConnection('stopped', {
          code: 'engine_stopped',
          message: 'The Ostio hub is not running.',
          fix: 'Select Start again to start it.'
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
          message: 'The Ostio hub is not running.',
          fix: 'Select Start again to start it.'
        })
      }
    }
  }

  const agentSetup = createAgentSetup()

  registerIpcHandlers({
    agentSetup,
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
    getState: () => poller.getLastState(),
    getSettings: () => loadSettings(),
    saveSettings: (patch) => {
      const saved = saveSettings(patch)
      if (mainWindow && !mainWindow.isDestroyed()) {
        applyWindowAppearance(mainWindow, saved)
      }
      return saved
    },
    startTerminal: (req) => terminalManager.startTerminal(req),
    writeTerminal: (id, data) => terminalManager.writeTerminal(id, data),
    resizeTerminal: (id, cols, rows) => terminalManager.resizeTerminal(id, cols, rows),
    closeTerminal: (id) => terminalManager.closeTerminal(id),
    getTerminalBuffer: (id) => terminalManager.getBuffer(id),
    isKnownFolder: (folder) => {
      const target = folder.toLowerCase()
      const state = poller.getLastState()
      if (state?.sessions.some((s) => s.folder.toLowerCase() === target)) return true
      return terminalManager.listTerminals().some((t) => t.folder.toLowerCase() === target)
    }
  })

  ipcMain.on('ostio:subscribe', (event) => {
    event.sender.send('ostio:connection', {
      connection: poller.getConnection(),
      can: capabilities,
      error: lastError
    })
    event.sender.send('ostio:terminals', terminalManager.listTerminals())
    const state = poller.getLastState()
    if (state) {
      event.sender.send('ostio:state', state)
    }
  })

  attachWindow(createWindow(resourcesDir))
  void bootEngine().then(() => {
    if (app.isPackaged) void agentSetup.updateOld()
  })

  app.on('activate', () => {
    showMainWindow()
  })

  app.on('before-quit', () => {
    isQuitting = true
    poller.stop()
    tray.destroy()
    void terminalManager.stopAll()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
