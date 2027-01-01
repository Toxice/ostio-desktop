// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { NotBroughtBack, Restore } from './Restore'

afterEach(cleanup)

const session = (name: string, exists = true) => ({ name, agentId: 'claude', folder: `C:\\code\\${name}`, exists })

describe('Restore', () => {
  it('lists the last sessions ticked, and brings back those that stay ticked', async () => {
    const onBring = vi.fn(async () => {})
    const list = ['orders_api', 'orders_web', 'docs', 'auth_fix'].map((n) => session(n))
    render(<Restore sessions={list} onBring={onBring} onFresh={() => {}} />)
    expect(screen.getByRole('button', { name: 'Bring back 4 sessions' })).toBeEnabled()
    expect(screen.getByText('C:\\code\\docs')).toBeInTheDocument()
    for (const name of [/docs/, /orders_web/, /auth_fix/]) fireEvent.click(screen.getByRole('checkbox', { name }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bring back 1 session' }))
    })
    expect(onBring).toHaveBeenCalledWith([list[0]])
    fireEvent.click(screen.getByRole('checkbox', { name: /orders_api/ }))
    expect(screen.getByRole('button', { name: 'Bring back 0 sessions' })).toBeDisabled()
  })

  it('starts fresh', () => {
    const onFresh = vi.fn()
    render(<Restore sessions={[session('a')]} onBring={async () => {}} onFresh={onFresh} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start fresh' }))
    expect(onFresh).toHaveBeenCalledTimes(1)
  })
})

describe('NotBroughtBack', () => {
  it('names the missing folder and leads to another one', () => {
    const onChoose = vi.fn()
    const onHide = vi.fn()
    render(<NotBroughtBack session={session('auth_fix', false)} problem={null} onChoose={onChoose} onHide={onHide} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'auth_fix was not brought back. Its folder C:\\code\\auth_fix no longer exists.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Choose another folder' }))
    expect(onChoose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(onHide).toHaveBeenCalledTimes(1)
  })

  it('gives another reason as it is', () => {
    render(<NotBroughtBack session={session('a')} problem="Claude Code (claude) was not found on PATH." onChoose={() => {}} onHide={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('a was not brought back. Claude Code (claude) was not found on PATH.')
    expect(screen.queryByRole('button', { name: 'Choose another folder' })).toBeNull()
  })
})
