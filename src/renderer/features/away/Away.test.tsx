// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Away, useAway } from './Away'
import { emptyState } from '../../../shared/empty-state'
import type { EngineState, Session } from '../../../shared/types'
import type { AwayItem } from '../../state/away'

const session = (status: string): Session => ({
  id: 'claude:1',
  agent: 'Claude Code',
  name: 'api',
  folder: 'C:\\repo',
  status,
  asks: false,
  blind: false,
  seen: new Date().toISOString()
})
const NO_TERMINALS: never[] = []
const waiting = new Set<string>()

function Harness({ focused, state }: { focused: boolean; state: EngineState }) {
  const [away, hide] = useAway(focused, state, NO_TERMINALS)
  return away ? <Away {...away} waiting={waiting} onOpen={() => {}} onHide={hide} /> : <p>no list</p>
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 12, 45))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('while the user was away', () => {
  const leave = (minutes: number, after: EngineState) => {
    const working = emptyState({ sessions: [session('working')] })
    const { rerender } = render(<Harness focused state={working} />)
    rerender(<Harness focused={false} state={working} />)
    rerender(<Harness focused={false} state={after} />)
    act(() => void vi.advanceTimersByTime(minutes * 60_000))
    rerender(<Harness focused state={after} />)
    return rerender
  }

  it('shows the list after 5 minutes, until the user hides it', () => {
    const idle = emptyState({ sessions: [session('idle')] })
    const rerender = leave(38, idle)
    expect(screen.getByRole('heading', { name: 'While you were away, 12:45 to 13:23' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /api Finished\./ })).toBeInTheDocument()
    rerender(<Harness focused={false} state={idle} />)
    rerender(<Harness focused state={idle} />)
    expect(screen.getByRole('heading')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hide the list' }))
    expect(screen.getByText('no list')).toBeInTheDocument()
  })

  it('shows nothing under 5 minutes, or when nothing happened', () => {
    leave(4.9, emptyState({ sessions: [session('idle')] }))
    expect(screen.getByText('no list')).toBeInTheDocument()
    cleanup()
    leave(30, emptyState({ sessions: [session('working')] }))
    expect(screen.getByText('no list')).toBeInTheDocument()
  })
})

describe('the list', () => {
  const item = (i: number, o: Partial<AwayItem> = {}): AwayItem => ({
    at: new Date().toISOString(),
    who: `agent_${i}`,
    what: 'Finished.',
    open: { kind: 'session', id: `s${i}` },
    ...o
  })
  const show = (items: AwayItem[], o: { waiting?: Set<string>; onOpen?: (i: AwayItem) => void } = {}) =>
    render(
      <Away from={0} to={0} items={items} waiting={o.waiting ?? waiting} onOpen={o.onOpen ?? (() => {})} onHide={() => {}} />
    )

  it('has at most 50 lines and says how many more there are', () => {
    show(Array.from({ length: 62 }, (_, i) => item(i)))
    expect(screen.getAllByRole('listitem')).toHaveLength(51)
    expect(screen.getByText('and 12 more')).toBeInTheDocument()
  })

  it('opens what a line is about, cleans its text, and marks only what still waits', () => {
    const onOpen = vi.fn()
    const ask = (id: string) => item(1, { who: id, what: 'Needs you:\u202E message to allow', open: { kind: 'waiting', id } })
    show([ask('a'), ask('b')], { waiting: new Set(['a']), onOpen })
    const [a, b] = screen.getAllByRole('button', { name: /Needs you: message to allow/ })
    expect(a).toHaveAttribute('data-needs', 'true')
    expect(b).not.toHaveAttribute('data-needs')
    fireEvent.click(a)
    expect(onOpen.mock.calls[0][0].open).toEqual({ kind: 'waiting', id: 'a' })
  })
})
