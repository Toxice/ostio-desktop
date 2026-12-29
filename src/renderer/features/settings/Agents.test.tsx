// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Agents } from './Agents'
import type { AgentLink, SetupResult } from '../../../shared/types'

afterEach(cleanup)

const link = (state: AgentLink['state'], over: Partial<AgentLink> = {}): AgentLink => ({
  id: 'claude',
  name: 'Claude Code',
  state,
  folder: 'C:\\x',
  commands: [],
  note: '',
  after: 'Restart the Claude Code sessions that are open.',
  problem: '',
  ...over
})

async function show(links: AgentLink[] | null, result?: SetupResult) {
  const load = vi.fn(async () => links)
  const change = (state: AgentLink['state']) =>
    vi.fn(async (_id: string): Promise<SetupResult> => result ?? { ok: true, agent: link(state) })
  const onConnect = change('on')
  const onDisconnect = change('off')
  await act(async () => {
    render(<Agents load={load} onConnect={onConnect} onDisconnect={onDisconnect} />)
  })
  return { load, onConnect, onDisconnect }
}
const row = (name = 'Claude Code') => screen.getByRole('listitem', { name })
const click = (name: string) =>
  act(async () => {
    fireEvent.click(within(row()).getByRole('button', { name }))
  })

describe('Agents in Settings', () => {
  it('says the state of each agent and offers what fits it', async () => {
    for (const [state, words, button] of [
      ['on', 'Connected', 'Disconnect'],
      ['off', 'Not connected', 'Connect'],
      ['old', 'Update needed', 'Update'],
      ['manual', 'Manual steps needed', null],
      ['unknown', 'Could not check', 'Try again']
    ] as const) {
      await show([link(state)])
      expect(row()).toHaveTextContent(words)
      expect(within(row()).queryAllByRole('button').map((b) => b.textContent)).toEqual(button ? [button] : [])
      cleanup()
    }
    await show([])
    expect(screen.getByText('No agents found on this computer.')).toBeInTheDocument()
  })

  it('connects, and says what to do with the open sessions', async () => {
    const { onConnect } = await show([link('off'), link('off', { id: 'antigravity', name: 'Antigravity' })])
    await click('Connect')
    expect(onConnect).toHaveBeenCalledWith('claude')
    expect(row()).toHaveTextContent('Connected')
    expect(row()).toHaveTextContent('Restart the Claude Code sessions that are open.')
    expect(row('Antigravity')).toHaveTextContent('Not connected')
  })

  it('asks before it disconnects', async () => {
    const { onDisconnect } = await show([link('on')])
    await click('Disconnect')
    expect(row()).toHaveTextContent('Disconnect Claude Code? Its sessions can no longer exchange messages.')
    expect(onDisconnect).not.toHaveBeenCalled()
    expect(within(row()).getAllByRole('button').at(-1)).toBe(document.activeElement)
    expect(document.activeElement).toHaveTextContent('Cancel')
    await click('Cancel')
    expect(row()).not.toHaveTextContent('Its sessions can no longer')
    await click('Disconnect')
    await click('Disconnect')
    expect(onDisconnect).toHaveBeenCalledTimes(1)
    expect(row()).toHaveTextContent('Not connected')
    expect(row()).not.toHaveTextContent('Restart the Claude Code')
  })

  it('shows a failure in its own row', async () => {
    await show([link('off')], { ok: false, message: 'It broke.', fix: 'Try later.', output: 'exit 1' })
    await click('Connect')
    expect(within(row()).getByRole('alert')).toHaveTextContent('It broke. Try later.')
    expect(row()).toHaveTextContent('exit 1')
    expect(row()).toHaveTextContent('Not connected')
  })

  it('does not call a failed check "no agents"', async () => {
    const { load } = await show(null)
    expect(screen.getByText('Could not check your agents.')).toBeInTheDocument()
    expect(screen.queryByText('No agents found on this computer.')).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('asks again on Try again', async () => {
    const { load } = await show([link('unknown', { problem: 'Claude Code did not list its plugins in time' })])
    expect(row()).toHaveTextContent('Claude Code did not list its plugins in time')
    await click('Try again')
    expect(load).toHaveBeenCalledTimes(2)
  })
})
