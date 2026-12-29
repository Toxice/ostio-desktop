import { BrowserWindow, screen, type BrowserWindowConstructorOptions } from 'electron'
import { join } from 'node:path'
import { clampBoundsToDisplays, loadSettings, saveSettings } from './store'

const MIN_WIDTH = 900
const MIN_HEIGHT = 600
const DEFAULT_WIDTH = 1100
const DEFAULT_HEIGHT = 720
const TITLE_BAR_HEIGHT = 40

function isAllowedNavigation(targetUrl: string): boolean {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!devUrl) return false
  try {
    return new URL(targetUrl).origin === new URL(devUrl).origin
  } catch {
    return false
  }
}

export function createWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const settings = loadSettings()
  const displays = screen.getAllDisplays().map((d) => d.workArea)
  const initialBounds = settings.windowBounds
    ? clampBoundsToDisplays(settings.windowBounds, displays)
    : { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }

  const options: BrowserWindowConstructorOptions = {
    title: 'Actum',
    width: initialBounds.width,
    height: initialBounds.height,
    ...(typeof initialBounds.x === 'number' && typeof initialBounds.y === 'number'
      ? { x: initialBounds.x, y: initialBounds.y }
      : {}),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? {} : { titleBarOverlay: { height: TITLE_BAR_HEIGHT } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false
    }
  }

  const win = new BrowserWindow(options)

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleBoundsSave = () => {
    if (win.isDestroyed() || win.isMinimized() || win.isMaximized()) return
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized() || win.isMaximized()) return
      const b = win.getBounds()
      saveSettings({
        windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height }
      })
    }, 250)
  }

  win.on('resize', scheduleBoundsSave)
  win.on('move', scheduleBoundsSave)
  win.on('closed', () => {
    if (saveTimer !== null) clearTimeout(saveTimer)
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault()
    }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}
