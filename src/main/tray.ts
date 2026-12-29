import { Menu, Tray, nativeImage } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { appIconPath } from './icons'

export interface AppTrayOptions {
  resourcesDir: string
  onShow: () => void
  onQuit: () => void
}

export interface AppTray {
  isAvailable: () => boolean
  updateWaitingCount: (count: number) => void
  destroy: () => void
}

function loadTrayIcon(resourcesDir: string) {
  const candidates = [
    join(resourcesDir, 'trayTemplate.png'),
    appIconPath(resourcesDir, process.platform)
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate)
      if (!img.isEmpty()) {
        if (process.platform === 'darwin') {
          img.setTemplateImage(true)
        }
        return img
      }
    }
  }
  return nativeImage.createEmpty()
}

export function createAppTray(options: AppTrayOptions): AppTray {
  if (process.env['ACTUM_NO_TRAY'] === '1') {
    return {
      isAvailable: () => false,
      updateWaitingCount: () => {},
      destroy: () => {}
    }
  }

  let tray: Tray | null = null
  try {
    const icon = loadTrayIcon(options.resourcesDir)
    tray = new Tray(icon)
    tray.on('click', () => options.onShow())
  } catch {
    tray = null
  }

  const renderMenu = (count: number) => {
    if (!tray || tray.isDestroyed()) return
    const statusLabel =
      count === 0 ? 'All clear' : count === 1 ? '1 needs you' : `${count} need you`
    tray.setToolTip(count === 0 ? 'Actum' : `Actum: ${statusLabel}`)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: statusLabel, enabled: false },
        { type: 'separator' },
        { label: 'Show Actum', click: () => options.onShow() },
        { type: 'separator' },
        { label: 'Quit Actum', click: () => options.onQuit() }
      ])
    )
  }

  renderMenu(0)

  return {
    isAvailable: () => Boolean(tray && !tray.isDestroyed()),
    updateWaitingCount(count: number) {
      renderMenu(count)
    },
    destroy() {
      if (tray && !tray.isDestroyed()) {
        tray.destroy()
      }
      tray = null
    }
  }
}
