// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { Button } from './Button'
import { Field } from './Field'
import { StatusShape } from './StatusShape'
import { Dialog } from './Dialog'
import { Menu } from './Menu'
import { Tabs } from './Tabs'
import { Icon } from './Icon'

afterEach(() => {
  cleanup()
})

describe('Button', () => {
  it('renders native button kinds, icon, and handles click', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <Button kind="needs" icon="send" onClick={onClick}>
        Allow
      </Button>
    )
    const btn = screen.getByRole('button', { name: 'Allow' })
    expect(btn.tagName).toBe('BUTTON')
    expect(btn).toHaveAttribute('data-kind', 'needs')
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('respects disabled state', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <Button kind="main" disabled onClick={onClick}>
        Send
      </Button>
    )
    const btn = screen.getByRole('button', { name: 'Send' })
    expect(btn).toBeDisabled()
    await user.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('Field', () => {
  it('associates label and error with the input', () => {
    render(
      <Field
        id="session-name"
        label="Session name"
        value=""
        onChange={() => {}}
        error="Enter a name to continue."
      />
    )
    const input = screen.getByLabelText('Session name')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Enter a name to continue.')).toBeInTheDocument()
  })
})

describe('StatusShape', () => {
  it('renders aria-hidden indicator for each state', () => {
    const states = ['working', 'idle', 'away', 'broken'] as const
    const { container } = render(
      <div>
        {states.map((s) => (
          <StatusShape key={s} state={s} />
        ))}
      </div>
    )
    const shapes = container.querySelectorAll('[data-status-shape]')
    expect(shapes).toHaveLength(4)
    for (const shape of shapes) {
      expect(shape).toHaveAttribute('aria-hidden', 'true')
    }
  })
})

describe('Icon', () => {
  it('renders decorative icons aria-hidden and labeled icons with role img', () => {
    const { container } = render(
      <div>
        <Icon name="plus" />
        <Icon name="settings" label="Settings" />
      </div>
    )
    const svgs = container.querySelectorAll('svg')
    expect(svgs).toHaveLength(2)
    expect(svgs[0]).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('img', { name: 'Settings' })).toBeInTheDocument()
  })
})

describe('Dialog', () => {
  it('closes on Escape and returns focus to its opener', async () => {
    const user = userEvent.setup()

    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <div>
          <Button kind="main" onClick={() => setOpen(true)}>
            Open dialog
          </Button>
          <Dialog open={open} title="New session" onClose={() => setOpen(false)}>
            <Button kind="plain" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </Dialog>
        </div>
      )
    }

    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open dialog' })
    opener.focus()
    await user.click(opener)

    const dialog = screen.getByRole('dialog', { name: 'New session' })
    expect(dialog).toBeInTheDocument()
    expect(dialog.tagName).toBe('DIALOG')

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })
})

describe('Tabs', () => {
  it('moves between tabs with arrow keys and exposes tab roles', async () => {
    const user = userEvent.setup()

    function Harness() {
      const [value, setValue] = useState('messages')
      return (
        <Tabs
          value={value}
          onChange={setValue}
          tabs={[
            { id: 'messages', label: 'Messages' },
            { id: 'terminal', label: 'Terminal' },
            { id: 'diff', label: 'Diff' }
          ]}
        />
      )
    }

    render(<Harness />)
    const tablist = screen.getByRole('tablist')
    expect(tablist).toBeInTheDocument()

    const messagesTab = screen.getByRole('tab', { name: 'Messages' })
    const terminalTab = screen.getByRole('tab', { name: 'Terminal' })
    const diffTab = screen.getByRole('tab', { name: 'Diff' })

    expect(messagesTab).toHaveAttribute('aria-selected', 'true')
    messagesTab.focus()

    await user.keyboard('{ArrowRight}')
    expect(terminalTab).toHaveFocus()
    expect(terminalTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowRight}')
    expect(diffTab).toHaveFocus()
    expect(diffTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowLeft}')
    expect(terminalTab).toHaveFocus()
    expect(terminalTab).toHaveAttribute('aria-selected', 'true')
  })
})

describe('Menu', () => {
  it('opens and activates items by keyboard and returns focus on Escape', async () => {
    const user = userEvent.setup()
    const onPause = vi.fn()
    const onSettings = vi.fn()

    render(
      <Menu
        trigger="More actions"
        items={[
          { id: 'pause', label: 'Pause', onSelect: onPause },
          { id: 'settings', label: 'Settings', onSelect: onSettings }
        ]}
      />
    )

    const trigger = screen.getByRole('button', { name: 'More actions' })
    trigger.focus()
    await user.keyboard('{Enter}')

    const menu = screen.getByRole('menu')
    expect(menu).toBeInTheDocument()

    const pauseItem = screen.getByRole('menuitem', { name: 'Pause' })
    const settingsItem = screen.getByRole('menuitem', { name: 'Settings' })
    expect(pauseItem).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(settingsItem).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(onSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    // Open again and close with Escape
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
