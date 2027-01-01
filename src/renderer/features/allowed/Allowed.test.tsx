import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Allowed } from './Allowed'
import { makeMockBridge } from '../../mock-bridge'
import { makeSession, makeTalk } from '../../../shared/test-data'
import type { Bridge, Session, Talk } from '../../../shared/types'

const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString()
const talks: Talk[] = [
  makeTalk({ id: 't1', a: 'orders_api', b: 'orders_web', allowed: true, allowed_at: at(28, 10, 42) }),
  makeTalk({ id: 't2', a: 'docs', b: 'orders_api', allowed: true, allowed_at: at(30, 9, 12), each_time: true }),
  makeTalk({ id: 't3', a: 'docs', b: 'old_one', allowed: true }),
  makeTalk({ id: 't4', a: 'docs', b: 'orders_web', allowed: false, state: 'asked' })
]
const draw = (takeBack: Bridge['takeBack'] = async () => ({ ok: true }), list = talks, sessions: Session[] = []) => {
  window.ostio = makeMockBridge({ takeBack })
  const view = (t: Talk[]) => <Allowed open talks={t} sessions={sessions} onClose={() => {}} />
  const { rerender } = render(view(list))
  return (t: Talk[]) => rerender(view(t))
}
const row = (names: string) => within(screen.getByText(names).closest('li')!)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 14, 0) }) // a Wednesday
})
afterEach(() => vi.useRealTimers())

describe('the list of allowed conversations', () => {
  it('names both agents, the day, and if Ostio asks again', () => {
    draw()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    row('orders_api and orders_web').getByText('Allowed Monday, 10:42. Ostio does not ask again.')
    row('docs and orders_api').getByText('Allowed today, 09:12. Ostio asks each time.')
    row('docs and old_one').getByText('Allowed. Ostio does not ask again.') // an older hub got that yes
  })

  it('says that Ostio asks for a message of another person to a session that may act without asking', () => {
    const sessions = [makeSession({ name: 'orders_web', asks: true }), makeSession({ id: '2', name: 'orders_api' })]
    draw(undefined, [talks[0], { ...talks[0], id: 't9', a: 'dana/shop' }], sessions)
    row('orders_api and orders_web').getByText('Allowed Monday, 10:42. Ostio does not ask again.')
    row('dana/shop and orders_web').getByText('Allowed Monday, 10:42. Ostio asks for each message to orders_web.')
  })

  it('asks once more with the focus on Cancel, takes it back, and says what cannot be called back', async () => {
    const takeBack = vi.fn(async () => ({ ok: true as const }))
    const rerender = draw(takeBack)
    await userEvent.click(row('orders_api and orders_web').getByRole('button', { name: 'Take back' }))
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    screen.getByText('The next message will wait for you. Messages already delivered cannot be called back.')
    expect(takeBack).not.toHaveBeenCalled()

    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(row('orders_api and orders_web').getByRole('button', { name: 'Take back' })).toHaveFocus()

    await userEvent.keyboard('{Enter}')
    await userEvent.click(row('orders_api and orders_web').getByRole('button', { name: 'Take back' }))
    expect(takeBack).toHaveBeenCalledExactlyOnceWith('t1')
    rerender(talks.slice(1))
    expect(screen.getByRole('status')).toHaveTextContent(
      'Taken back. The next message between orders_api and orders_web waits for you. Messages that were already delivered cannot be called back.'
    )
    expect(screen.queryByText('orders_api and orders_web')).toBeNull()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })

  it('keeps the permission in the list and says why when the hub refuses', async () => {
    draw(async () => ({ ok: false, message: 'It cannot be saved.', fix: 'Try again.' }))
    const { getByRole } = row('orders_api and orders_web')
    await userEvent.click(getByRole('button', { name: 'Take back' }))
    await userEvent.click(getByRole('button', { name: 'Take back' }))
    expect(screen.getByRole('alert')).toHaveTextContent('It cannot be saved. Try again.')
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('says so when nothing is allowed', () => {
    draw(undefined, [talks[3]])
    screen.getByText('No conversation is allowed. Every message waits for you.')
  })
})
