// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { Practice } from './Practice'
import type { Bridge } from '../../../shared/types'

const touched: string[] = []

beforeEach(() => {
  vi.useFakeTimers()
  touched.length = 0
  // Anything that practice asks of the app would be seen here
  window.ostio = new Proxy({} as Bridge, {
    get: (_t, name) => {
      touched.push(String(name))
      return async () => ({ ok: true })
    }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete window.ostio
})

const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
const click = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })))

function start() {
  const onEnd = vi.fn()
  render(
    <Practice
      sidebarWidth={260}
      sidebarCollapsed={false}
      onToggleSidebar={() => {}}
      onOpenSettings={() => {}}
      onResize={() => {}}
      onNewSession={() => {}}
      onEnd={onEnd}
    />
  )
  return onEnd
}

async function messageWaits() {
  await pass(900)
  expect(
    screen.getByRole('heading', { name: 'practice_a wants to message practice_b' })
  ).toBeInTheDocument()
  await pass(1000)
}

describe('Practice', () => {
  it('shows two agents that are marked as practice, and one message that waits', async () => {
    start()
    expect(screen.getAllByText('Practice agent')).toHaveLength(2)
    expect(screen.getByText(/These two agents are not real/)).toBeInTheDocument()
    await messageWaits()
    expect(screen.getByText('1 needs you')).toBeInTheDocument()
  })

  it.each(['Allow', 'Allow, ask each time'])(
    'delivers the message after %s, and the other agent answers',
    async (yes) => {
      start()
      await messageWaits()
      await click(yes)
      expect(screen.queryByRole('heading', { name: /wants to message/ })).toBeNull()
      expect(screen.getByText(/I renamed the field/)).toBeInTheDocument()
      await pass(1500)
      expect(screen.getByText('Done. I use "title" now.')).toBeInTheDocument()
      expect(screen.getByText(/No project file changed and no real agent ran/)).toBeInTheDocument()
      expect(touched).toEqual([])
    }
  )

  it('delivers nothing after Refuse, says so, and can start again', async () => {
    const onEnd = start()
    await messageWaits()
    await click('Refuse')
    await click('Refuse for 24 hours')
    expect(screen.getByText(/Nothing was delivered to practice_b/)).toBeInTheDocument()
    expect(screen.queryByText(/I renamed the field/)).toBeNull()
    expect(touched).toEqual([])

    await click('Practice again')
    await messageWaits()
    expect(onEnd).not.toHaveBeenCalled()
    await click('End practice')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})
