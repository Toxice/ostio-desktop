import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PlanButton, PlanNote, pausedByPlan } from './StopPlan'
import { makeMockBridge } from '../../mock-bridge'
import { useStore } from '../../state/store'
import { makeTalk } from '../../../shared/test-data'
import type { Row } from '../../state/rows'
import type { ActionResult, Talk } from '../../../shared/types'

const lead: Row = {
  id: 'claude:lead',
  name: 'lead',
  agent: 'Claude Code',
  folder: 'C:\\repo',
  line: '',
  state: 'working',
  needsYou: false,
  unread: 0,
  place: 'local',
  terminalId: 't'
}
const talk = (b: string, o: Partial<Talk> = {}) => makeTalk({ id: b, a: 'lead', b, ...o })
const TALKS = [
  talk('api'),
  talk('docs', { state: 'asked' }),
  talk('old', { state: 'paused', stopped: true }),
  talk('no', { state: 'refused' }),
  makeTalk({ id: 'other', a: 'api', b: 'docs' })
]
const paused = (talks: Talk[], ids: string[]) =>
  talks.map((t) => (ids.includes(t.id) ? { ...t, state: 'paused', stopped: true } : t))

const view = (talks: Talk[], onTell = () => {}) => (
  <>
    <PlanButton row={lead} talks={talks} />
    <PlanNote row={lead} talks={talks} onTell={onTell} />
  </>
)
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
const ok = async (_id: string): Promise<ActionResult> => ({ ok: true })

afterEach(() => {
  useStore.setState({ orchestrator: null, stoppedPlan: null })
  delete window.ostio
})

describe('stopping the plan', () => {
  it('pauses the open conversations of the orchestrator, and continues only those', async () => {
    const pause = vi.fn(ok)
    const goOn = vi.fn(ok)
    window.ostio = makeMockBridge({ pause, goOn })
    useStore.setState({ orchestrator: lead.id })
    const { rerender } = render(view(TALKS))
    await press('Stop this plan')
    expect(pause.mock.calls).toEqual([['api'], ['docs']])

    const now = paused(TALKS, ['api', 'docs'])
    const onTell = vi.fn()
    rerender(view(now, onTell))
    expect(screen.getByRole('status')).toHaveTextContent(
      'The 2 conversations of lead are paused. Messages that were delivered cannot be called back, and agents that already work go on. Other conversations are not changed.'
    )
    await press('Tell lead')
    expect(onTell).toHaveBeenCalledTimes(1)

    await press('Let it go on')
    expect(goOn.mock.calls).toEqual([['api'], ['docs']])
    rerender(view(TALKS))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: 'Stop this plan' })).toBeInTheDocument()
  })

  it('says which conversation could not be paused, and tries that one again', async () => {
    const pause = vi.fn(async (id: string): Promise<ActionResult> =>
      id === 'docs' ? { ok: false, message: 'The hub did not answer.', fix: 'Try again.' } : { ok: true }
    )
    window.ostio = makeMockBridge({ pause })
    useStore.setState({ orchestrator: lead.id })
    const { rerender } = render(view(TALKS))
    await press('Stop this plan')
    rerender(view(paused(TALKS, ['api'])))
    expect(screen.getByRole('status')).toHaveTextContent('The conversation of lead and api is paused.')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The conversation with docs is not paused. The hub did not answer. Try again.'
    )
    pause.mockClear()
    pause.mockImplementation(ok)
    await press('Pause it too')
    expect(pause.mock.calls).toEqual([['docs']])
    rerender(view(paused(TALKS, ['api', 'docs'])))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('The 2 conversations of lead are paused.')
  })

  it('leaves alone what the user has continued by hand', async () => {
    const goOn = vi.fn(ok)
    window.ostio = makeMockBridge({ goOn })
    useStore.setState({ stoppedPlan: { id: lead.id, talks: ['api', 'docs'], failed: null } })
    render(view(paused(TALKS, ['docs'])))
    await press('Let it go on')
    expect(goOn.mock.calls).toEqual([['docs']])
  })

  it('is offered only to the orchestrator with something to pause', () => {
    const { rerender } = render(view(TALKS))
    expect(screen.queryByRole('button')).toBeNull()
    act(() => useStore.setState({ orchestrator: lead.id }))
    expect(screen.getByRole('button', { name: 'Stop this plan' })).toBeInTheDocument()
    rerender(view(TALKS.slice(2)))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('counts as stopped only while one of its conversations is paused', () => {
    const plan = { id: lead.id, talks: ['api'], failed: null }
    expect(pausedByPlan(plan, paused(TALKS, ['api']))).toEqual(['api'])
    expect(pausedByPlan(plan, TALKS)).toEqual([])
    expect(pausedByPlan(null, TALKS)).toEqual([])
  })
})
