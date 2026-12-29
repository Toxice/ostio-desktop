// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Jump, type JumpEntry } from './Jump'

afterEach(() => {
  cleanup()
})

describe('Jump dialog', () => {
  it('filters sessions and commands and runs the selected entry on Enter', () => {
    const onApi = vi.fn()
    const onDiff = vi.fn()
    const onClose = vi.fn()

    const entries: JumpEntry[] = [
      { id: 's1', kind: 'session', label: 'api_work', detail: 'Claude Code', onSelect: onApi },
      { id: 's2', kind: 'session', label: 'db_schema', detail: 'Codex CLI', onSelect: () => {} },
      { id: 'c1', kind: 'command', label: 'Open Diff tab', detail: 'Alt+3', onSelect: onDiff }
    ]

    render(<Jump open={true} entries={entries} onClose={onClose} />)

    const input = screen.getByRole('combobox', { name: /jump to session or command/i })
    expect(input).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'diff' } })
    expect(screen.queryByText('api_work')).not.toBeInTheDocument()
    expect(screen.getByText('Open Diff tab')).toBeInTheDocument()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onDiff).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
