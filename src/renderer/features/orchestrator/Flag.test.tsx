import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { FlagButton, FlagNotes, useFlagEnds } from './Flag'
import { useStore } from '../../state/store'
import type { Row } from '../../state/rows'

const row = (name: string, o: Partial<Row> = {}): Row => ({
  id: `claude:${name}`,
  name,
  agent: 'Claude Code',
  folder: 'C:\\repo',
  line: '',
  state: 'idle',
  needsYou: false,
  unread: 0,
  place: 'local',
  terminalId: `t-${name}`,
  ...o
})

interface HarnessProps {
  open: Row
  rows: Row[]
  terminal?: boolean
  onType?: (terminalId: string, text: string) => Promise<string | null>
  onOpen?: (row: Row) => void
}
function Harness({ open, rows, terminal = false, onType = async () => null, onOpen = () => {} }: HarnessProps) {
  useFlagEnds(rows, true)
  return (
    <>
      <FlagButton key={open.id} row={open} onType={onType} onShow={() => {}} />
      <FlagNotes row={open} rows={rows} inTerminal={terminal} onOpen={onOpen} />
    </>
  )
}
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
const lead = () => useStore.getState().orchestrator

afterEach(() => useStore.setState({ orchestrator: null, flagNote: null }))

describe('the orchestrator flag', () => {
  const [a, b] = [row('shop_lead'), row('orders_api')]

  it('types /orchestrate into the terminal, and then stands in the session', async () => {
    const onType = vi.fn(async () => null)
    render(<Harness open={a} rows={[a, b]} onType={onType} terminal />)
    await press('Make orchestrator')
    expect(onType.mock.calls).toEqual([['t-shop_lead', '/orchestrate']])
    expect(lead()).toBe(a.id)
    expect(screen.getByRole('button', { name: 'Orchestrator' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('This is the orchestrator. Type your task here. It shows you a plan before it writes to the other sessions.')
  })

  it('is not set when the terminal did not take the command', async () => {
    render(<Harness open={a} rows={[a]} onType={async () => 'Terminal is not running.'} />)
    await press('Make orchestrator')
    expect(lead()).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Terminal is not running.')
  })

  it('waits for the end of a turn, and says so when it is selected', async () => {
    const onType = vi.fn(async () => null)
    const busy = row('orders_api', { state: 'working' })
    const { rerender } = render(<Harness open={busy} rows={[busy]} onType={onType} />)
    expect(screen.queryByText(/in the middle of its work/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Make orchestrator' })).toHaveAttribute('aria-disabled', 'true')
    await press('Make orchestrator')
    expect(onType).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(
      'orders_api is in the middle of its work. You can make it the orchestrator when its turn ends.'
    )
    rerender(<Harness open={b} rows={[b]} onType={onType} />)
    expect(screen.queryByText(/in the middle of its work/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Make orchestrator' })).not.toHaveAttribute('aria-disabled')
  })

  it('moves: there is one, and the old session may still act as one', async () => {
    const onOpen = vi.fn()
    useStore.setState({ orchestrator: a.id })
    render(<Harness open={b} rows={[a, b]} onOpen={onOpen} />)
    await press('Make orchestrator')
    expect(lead()).toBe(b.id)
    expect(screen.getByRole('status')).toHaveTextContent(
      'orders_api is the orchestrator now. shop_lead may still act as one. Start a new conversation in it to end that.'
    )
    await press('Open shop_lead')
    expect(onOpen).toHaveBeenCalledWith(a)
    await press('Hide')
    expect(screen.queryByText(/may still act/)).toBeNull()
  })

  it('goes away when it is selected again, and types nothing', async () => {
    const onType = vi.fn(async () => null)
    useStore.setState({ orchestrator: a.id })
    render(<Harness open={a} rows={[a]} onType={onType} />)
    await press('Orchestrator')
    expect(lead()).toBeNull()
    expect(onType).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(
      'shop_lead has no flag any more. It may still act as orchestrator. Start a new conversation in it to end that.'
    )
  })

  it('says that Antigravity does not wake up', () => {
    const agy = row('shop_lead', { agent: 'Antigravity' })
    useStore.setState({ orchestrator: agy.id })
    render(<Harness open={agy} rows={[agy]} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Antigravity does not wake up for a message. It sees the replies only when you write to it again.'
    )
  })

  it('is lost when the session is closed or its terminal ends', () => {
    for (const rows of [[b], [row('shop_lead', { ended: true }), b]]) {
      useStore.setState({ orchestrator: a.id })
      const { unmount } = render(<Harness open={b} rows={rows} />)
      expect(lead()).toBeNull()
      unmount()
    }
  })
})
