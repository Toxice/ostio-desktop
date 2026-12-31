// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { nextStep, NextStep } from './NextStep'
import type { Row } from '../../state/rows'

afterEach(cleanup)

const row = (name: string, over: Partial<Row> = {}): Row => ({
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
  ...over
})
const unshared = (name: string) => row(name, { id: `term:${name}` })
const ASK = 'Ask orders_web to tell you in one sentence what it is working on.'

describe('nextStep', () => {
  const api = row('orders_api')

  it('asks for a second shared session, and names one that could be it', () => {
    expect(nextStep(api, [api], 0)).toEqual({ kind: 'share' })
    const web = unshared('orders_web')
    expect(nextStep(api, [api, web], 0)).toEqual({ kind: 'share', other: web })
  })

  it('has an example when two are shared, also with the session of a friend', () => {
    const web = row('orders_web')
    expect(nextStep(api, [api, web], 0)).toEqual({ kind: 'ask', other: web })
    const dana = row('dana/server', { place: 'friend', id: 'friend:dana/server' })
    expect(nextStep(api, [api, dana], 0)).toEqual({ kind: 'ask', other: dana })
  })

  it('says nothing for a session that is not shared, a friend, or after the first message', () => {
    const web = unshared('orders_web')
    expect(nextStep(web, [api, web], 0)).toBeNull()
    expect(nextStep(row('dana/server', { place: 'friend' }), [api], 0)).toBeNull()
    expect(nextStep(api, [api, row('orders_web')], 1)).toBeNull()
  })
})

describe.each([['in Messages', false], ['above the terminal', true]])('NextStep %s', (_n, bar) => {
  function show(rows: Row[], onPut?: (text: string) => Promise<string | null>) {
    const onOpen = vi.fn()
    const onNew = vi.fn()
    const step = nextStep(rows[0], rows, 0)!
    render(<NextStep row={rows[0]} step={step} bar={bar} onOpen={onOpen} onNew={onNew} onPut={onPut} />)
    return { onOpen, onNew }
  }
  const click = (name: string) =>
    act(async () => void fireEvent.click(screen.getByRole('button', { name })))

  it('leads to the other session, or to a new one', async () => {
    const web = unshared('orders_web')
    const { onOpen } = show([row('orders_api'), web])
    expect(screen.getByText(/at least two sessions are shared/)).toBeInTheDocument()
    await click('Open orders_web')
    expect(onOpen).toHaveBeenCalledWith(web.id)
    cleanup()
    const { onNew } = show([row('orders_api')])
    await click('New session')
    expect(onNew).toHaveBeenCalledTimes(1)
  })

  it('puts the example in the terminal without sending it', async () => {
    const onPut = vi.fn(async () => null)
    show([row('orders_api'), row('orders_web')], onPut)
    expect(screen.getByText(ASK)).toBeInTheDocument()
    expect(screen.getByText(/You press Enter yourself/)).toBeInTheDocument()
    await click('Put it in the terminal')
    expect(onPut).toHaveBeenCalledWith(ASK)
  })

  it('says why when the terminal does not take it', async () => {
    show([row('orders_api'), row('orders_web')], async () => 'The terminal has ended.')
    await click('Put it in the terminal')
    expect(screen.getByRole('alert')).toHaveTextContent('The terminal has ended.')
  })

  it('has only the example for a session that was started elsewhere', () => {
    show([row('orders_api', { terminalId: undefined }), row('orders_web')])
    expect(screen.getByText(ASK)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Put it in the terminal' })).toBeNull()
  })
})
