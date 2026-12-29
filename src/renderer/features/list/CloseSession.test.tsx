// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { CloseSession, closeKind } from './CloseSession'
import type { Row } from '../../state/rows'
import type { ActionResult, CloseTarget, TerminalInfo } from '../../../shared/types'

afterEach(cleanup)

const row = (over: Partial<Row>): Row => ({
  id: 'claude:1',
  name: 'api_work',
  agent: 'Claude Code',
  folder: 'C:\\repo',
  line: '',
  state: 'working',
  needsYou: false,
  unread: 0,
  place: 'local',
  ...over
})
const terminal = (state: TerminalInfo['state']): TerminalInfo => ({
  id: 't1',
  name: 'api_work',
  agent: 'Claude Code',
  folder: 'C:\\repo',
  state
})
const running = [terminal('running')]
const ended = [terminal('exited')]

describe('closeKind', () => {
  it('says what closing means for each session', () => {
    expect(closeKind(row({ id: 'term:t1', terminalId: 't1' }), running)).toBe('close')
    expect(closeKind(row({ terminalId: 't1' }), running)).toBe('close')
    expect(closeKind(row({ id: 'term:t1', terminalId: 't1' }), ended)).toBe('remove')
    expect(closeKind(row({ terminalId: 't1' }), ended)).toBe('close')
    expect(closeKind(row({}), [])).toBe('unshare')
    expect(closeKind(row({ id: 'friend:dana/x', place: 'friend' }), [])).toBeNull()
  })
})

describe('CloseSession', () => {
  const STOPS = 'This stops Claude Code. Anything it has not finished is lost.'
  const DELETES = 'Its conversations in Ostio are deleted.'
  const FILES = 'Files in the folder stay as they are.'

  function open(r: Row, terminals: TerminalInfo[], result: ActionResult = { ok: true }) {
    const onConfirm = vi.fn(async (_target: CloseTarget) => result)
    const onDone = vi.fn()
    render(<CloseSession row={r} terminals={terminals} onConfirm={onConfirm} onDone={onDone} />)
    return { onConfirm, onDone, text: screen.getByRole('dialog').textContent }
  }

  it('names what is lost for a running, shared session', async () => {
    const { onConfirm, onDone, text } = open(row({ terminalId: 't1' }), running)
    expect(screen.getByRole('dialog', { name: 'Close api_work?' })).toBeInTheDocument()
    for (const line of [STOPS, DELETES, FILES]) expect(text).toContain(line)
    await act(async () => {
      const button = screen.getByRole('button', { name: 'Close session' })
      fireEvent.click(button)
      fireEvent.click(button)
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm).toHaveBeenCalledWith({ terminalId: 't1', sessionId: 'claude:1' })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('leaves out what does not apply', () => {
    const notShared = open(row({ id: 'term:t1', terminalId: 't1' }), running)
    expect(notShared.text).toContain(STOPS)
    expect(notShared.text).not.toContain(DELETES)
    cleanup()
    const over = open(row({ terminalId: 't1' }), ended)
    expect(over.text).not.toContain('This stops')
    expect(over.text).toContain(DELETES)
    cleanup()
    const plain = open(row({ id: 'term:t1', terminalId: 't1', agent: 'Plain terminal' }), running)
    expect(plain.text).toContain('This stops the terminal. Anything it has not finished is lost.')
  })

  it('only stops sharing a session that was started elsewhere', async () => {
    const { onConfirm, text } = open(row({}), [])
    expect(screen.getByRole('dialog', { name: 'Stop sharing api_work?' })).toBeInTheDocument()
    expect(text).toContain('Claude Code keeps running in its own terminal. ' + DELETES)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    })
    expect(onConfirm).toHaveBeenCalledWith({ sessionId: 'claude:1' })
  })

  it('does nothing on Cancel', () => {
    const { onConfirm, onDone } = open(row({}), [])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('keeps a late failure of a dismissed question out of the next one', async () => {
    let answer!: (r: ActionResult) => void
    const onConfirm = vi.fn(() => new Promise<ActionResult>((r) => (answer = r)))
    const onDone = vi.fn()
    const show = (r: Row | null) => (
      <CloseSession row={r} terminals={[]} onConfirm={onConfirm} onDone={onDone} />
    )
    const { rerender } = render(show(row({})))
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    rerender(show(null))
    await act(async () => answer({ ok: false, message: 'The hub is off.', fix: '' }))
    rerender(show(row({ id: 'claude:2', name: 'other' })))
    expect(screen.getByRole('dialog', { name: 'Stop sharing other?' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()

    // and a late success does not close the next one
    fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    rerender(show(null))
    rerender(show(row({})))
    await act(async () => answer({ ok: true }))
    expect(onDone).not.toHaveBeenCalled()
  })

  it('stays open with the reason when it fails', async () => {
    const { onDone } = open(row({}), [], { ok: false, message: 'The hub is off.', fix: 'Start it.' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('The hub is off. Start it.')
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeEnabled()
    expect(onDone).not.toHaveBeenCalled()
  })
})
