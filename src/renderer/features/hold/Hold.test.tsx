import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HoldButton, HoldNote, useHold } from './Hold'
import { makeMessage, makeTalk } from '../../../shared/test-data'
import { makeMockBridge } from '../../mock-bridge'
import type { Bridge } from '../../../shared/types'

/** As the app puts it together; `on` is what the hub says. */
function Both({ on, waiting = 0 }: { on: boolean; waiting?: number }) {
  const hold = useHold()
  const messages = Array.from({ length: waiting }, (_, i) => makeMessage({ id: `m${i}`, state: 'waiting' }))
  return (
    <>
      <HoldButton on={on} onSet={hold.set} />
      <HoldNote on={on} talks={[makeTalk({ messages: [...messages, makeMessage({ id: 'x', state: 'held' })] })]} problem={hold.problem} />
    </>
  )
}
const bridge = (setHold: Bridge['setHold']) => {
  window.ostio = makeMockBridge({ setHold })
}

describe('holding all messages', () => {
  it('asks the hub, claims nothing before the hub says so, and keeps the focus on the button', async () => {
    const setHold = vi.fn(async () => ({ ok: true as const }))
    bridge(setHold)
    const { rerender } = render(<Both on={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hold all messages' }))
    expect(setHold).toHaveBeenCalledWith(true)
    expect(screen.queryByText('Messages on hold')).toBeNull()

    rerender(<Both on />)
    expect(screen.getByText('Messages on hold')).toBeInTheDocument()
    expect(screen.getByText('No agent receives a message until you release them.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The agents themselves keep working.')
    expect(screen.getByRole('status')).not.toHaveTextContent('held back')
    expect(screen.getByRole('button', { name: 'Release' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(setHold).toHaveBeenLastCalledWith(false)
  })

  it('counts what is held back, without what waits for the Allow of the user', () => {
    const { rerender } = render(<Both on waiting={1} />)
    expect(screen.getByRole('status')).toHaveTextContent('1 message is held back.')
    rerender(<Both on waiting={2} />)
    expect(screen.getByRole('status')).toHaveTextContent('2 messages are held back.')
  })

  it('says that nothing is on hold when the hub refuses, and that it still is when a release fails', async () => {
    bridge(async () => ({ ok: false, message: 'It cannot be saved.', fix: 'Try again.' }))
    const { rerender } = render(<Both on={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hold all messages' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Messages are not on hold. It cannot be saved. Try again.')
    expect(screen.queryByText('Messages on hold')).toBeNull()

    rerender(<Both on />)
    expect(screen.queryByRole('alert')).toBeNull() // it is on hold after all
    await userEvent.click(screen.getByRole('button', { name: 'Release' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Messages are still on hold. It cannot be saved. Try again.')
  })

  it('says so when the call itself fails', async () => {
    bridge(async () => Promise.reject(new Error('gone')))
    render(<Both on={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hold all messages' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Messages are not on hold. The hub did not answer.')
  })
})
