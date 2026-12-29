import { useEffect, useId, useState, type ReactNode } from 'react'
import { Dialog } from '../../ui/Dialog'
import type { DesktopSettings } from '../../../shared/types'

export type ResolvedTheme = 'dark' | 'light'

export function resolveTheme(
  mode: DesktopSettings['theme'],
  systemDark: boolean
): ResolvedTheme {
  if (mode === 'dark' || mode === 'light') return mode
  return systemDark ? 'dark' : 'light'
}

export function useResolvedTheme(mode: DesktopSettings['theme']): ResolvedTheme {
  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemDark(media.matches)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return resolveTheme(mode, systemDark)
}

const ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

export interface SettingsProps {
  open: boolean
  settings: DesktopSettings
  onSave: (patch: Partial<DesktopSettings>) => void
  onClose: () => void
  /** The list of agents, below the settings. */
  children?: ReactNode
}

export function Settings({ open, settings, onSave, onClose, children }: SettingsProps) {
  const themeId = useId()
  const closeId = useId()
  const zoomId = useId()

  return (
    <Dialog open={open} title="Settings" onClose={onClose}>
      <div className="settings-form">
        <div className="ui-field">
          <label className="ui-field-label" htmlFor={themeId}>
            Theme
          </label>
          <select
            id={themeId}
            className="ui-field-input"
            value={settings.theme}
            onChange={(e) =>
              onSave({ theme: e.target.value as DesktopSettings['theme'] })
            }
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>

        <label className="approval-checkbox-row">
          <input
            type="checkbox"
            checked={settings.notifications}
            onChange={(e) => onSave({ notifications: e.target.checked })}
          />
          <span>Show notifications for waiting items</span>
        </label>

        <label className="approval-checkbox-row">
          <input
            type="checkbox"
            checked={settings.terminalAlwaysDark}
            onChange={(e) => onSave({ terminalAlwaysDark: e.target.checked })}
          />
          <span>Keep terminal dark in light theme</span>
        </label>

        <div className="ui-field">
          <label className="ui-field-label" htmlFor={closeId}>
            When closing the window
          </label>
          <select
            id={closeId}
            className="ui-field-input"
            value={settings.closeTo}
            onChange={(e) =>
              onSave({ closeTo: e.target.value as DesktopSettings['closeTo'] })
            }
          >
            <option value="tray">Hide to tray while terminals run</option>
            <option value="quit">Ask before quitting</option>
          </select>
        </div>

        <div className="ui-field">
          <label className="ui-field-label" htmlFor={zoomId}>
            Zoom
          </label>
          <select
            id={zoomId}
            className="ui-field-input"
            value={String(settings.zoom)}
            onChange={(e) => onSave({ zoom: Number(e.target.value) })}
          >
            {ZOOM_STEPS.map((step) => (
              <option key={step} value={String(step)}>
                {Math.round(step * 100)}%
              </option>
            ))}
          </select>
        </div>
        {children}
      </div>
    </Dialog>
  )
}
