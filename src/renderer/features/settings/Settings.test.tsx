// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Settings, resolveTheme, useResolvedTheme } from './Settings'
import type { DesktopSettings } from '../../../shared/types'

afterEach(() => {
  cleanup()
})

const baseSettings: DesktopSettings = {
  theme: 'system',
  notifications: true,
  terminalAlwaysDark: false,
  closeTo: 'tray',
  zoom: 1,
  sidebarWidth: 260,
  sidebarCollapsed: false,
  pins: [],
  readPositions: {}
}

describe('theme resolution', () => {
  it('follows live system theme changes when set to system', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')

    let darkMatches = true
    const listeners = new Set<(e: { matches: boolean }) => void>()
    const origMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation(() => ({
      get matches() {
        return darkMatches
      },
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.delete(fn)
    }))

    function Harness({ mode }: { mode: DesktopSettings['theme'] }) {
      const resolved = useResolvedTheme(mode)
      return <span data-testid="resolved">{resolved}</span>
    }

    try {
      const { rerender } = render(<Harness mode="system" />)
      expect(screen.getByTestId('resolved')).toHaveTextContent('dark')

      // System flips to light while app is running
      act(() => {
        darkMatches = false
        for (const fn of listeners) fn({ matches: false })
      })
      expect(screen.getByTestId('resolved')).toHaveTextContent('light')

      // Explicit dark overrides system light
      rerender(<Harness mode="dark" />)
      expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})

describe('Settings dialog', () => {
  it('updates theme, notifications, terminal always dark, close behavior, and zoom', () => {
    const onSave = vi.fn()
    const onClose = vi.fn()

    render(
      <Settings
        open={true}
        settings={baseSettings}
        onSave={onSave}
        onClose={onClose}
      />
    )

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'light' } })
    expect(onSave).toHaveBeenCalledWith({ theme: 'light' })

    fireEvent.click(screen.getByLabelText('Show notifications for waiting items'))
    expect(onSave).toHaveBeenCalledWith({ notifications: false })

    fireEvent.click(screen.getByLabelText('Keep terminal dark in light theme'))
    expect(onSave).toHaveBeenCalledWith({ terminalAlwaysDark: true })

    fireEvent.change(screen.getByLabelText('When closing the window'), {
      target: { value: 'quit' }
    })
    expect(onSave).toHaveBeenCalledWith({ closeTo: 'quit' })

    fireEvent.change(screen.getByLabelText('Zoom'), { target: { value: '1.25' } })
    expect(onSave).toHaveBeenCalledWith({ zoom: 1.25 })
  })
})
