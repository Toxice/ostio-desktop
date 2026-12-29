import {
  BrowserWindow,
  nativeTheme,
  screen,
  type BrowserWindowConstructorOptions
} from 'electron'
import { join } from 'node:path'
import { appIconPath } from './icons'
import { clampBoundsToDisplays, loadSettings, saveSettings } from './store'
import type { DesktopSettings } from '../shared/types'

const MIN_WIDTH = 900
const MIN_HEIGHT = 600
const DEFAULT_WIDTH = 1100
const DEFAULT_HEIGHT = 720
const TITLE_BAR_HEIGHT = 40

// Matches surface.rail and text.primary from tokens.css for native window chrome buttons.
const OVERLAY_DARK = { color: '#1A1D1B', symbolColor: '#EDF0EE', height: TITLE_BAR_HEIGHT }
const OVERLAY_LIGHT = { color: '#E9EDEA', symbolColor: '#171B19', height: TITLE_BAR_HEIGHT }

export function applyWindowAppearance(win: BrowserWindow, settings: DesktopSettings): void {
  nativeTheme.themeSource = settings.theme
  if (win.isDestroyed()) return

  const dark =
    settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors)

  if (process.platform !== 'darwin' && typeof win.setTitleBarOverlay === 'function') {
    try {
      win.setTitleBarOverlay(dark ? OVERLAY_DARK : OVERLAY_LIGHT)
    } catch {
      // Linux desktops without titleBarOverlay ignore this cleanly
    }
  }

  const clampedZoom = Math.min(2, Math.max(0.8, settings.zoom))
  win.webContents.setZoomFactor(clampedZoom)
}

function isAllowedNavigation(targetUrl: string): boolean {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!devUrl) return false
  try {
    return new URL(targetUrl).origin === new URL(devUrl).origin
  } catch {
    return false
  }
}

export function createWindow(resourcesDir: string): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const settings = loadSettings()
  nativeTheme.themeSource = settings.theme
  const darkInitial =
    settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors)
  const displays = screen.getAllDisplays().map((d) => d.workArea)
  const initialBounds = settings.windowBounds
    ? clampBoundsToDisplays(settings.windowBounds, displays)
    : { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }

  const options: BrowserWindowConstructorOptions = {
    title: 'Actum',
    icon: appIconPath(resourcesDir, process.platform),
    width: initialBounds.width,
    height: initialBounds.height,
    ...(typeof initialBounds.x === 'number' && typeof initialBounds.y === 'number'
      ? { x: initialBounds.x, y: initialBounds.y }
      : {}),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac ? {} : { titleBarOverlay: darkInitial ? OVERLAY_DARK : OVERLAY_LIGHT }),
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
  win.webContents.on('did-finish-load', () => {
    applyWindowAppearance(win, loadSettings())
  })
  const onThemeUpdated = () => {
    applyWindowAppearance(win, loadSettings())
  }
  nativeTheme.on('updated', onThemeUpdated)
  win.on('closed', () => {
    nativeTheme.removeListener('updated', onThemeUpdated)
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
