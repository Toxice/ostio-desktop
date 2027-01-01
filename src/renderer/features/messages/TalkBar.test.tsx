import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TalkBar } from './TalkBar'
import { makeMockBridge } from '../../mock-bridge'
import { makeTalk } from '../../../shared/test-data'
import type { Talk } from '../../../shared/types'

const bar = (talk: Partial<Talk>) => (
  <TalkBar choices={[]} activeTalk={makeTalk(talk)} canDelivery={false} onSearch={() => {}} searchRef={null} />
)

describe('asking the user for each message', () => {
  it('is set to what the button says, and not switched', async () => {
    const askEachTime = vi.fn(async () => ({ ok: true as const }))
    window.ostio = makeMockBridge({ askEachTime })
    const { rerender } = render(bar({ allowed: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Ask me each time' }))
    expect(askEachTime).toHaveBeenLastCalledWith('t1', true)
    expect(screen.queryByText('Every message waits for you')).toBeNull()

    rerender(bar({ allowed: true, each_time: true }))
    expect(screen.getByText('Every message waits for you')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stop asking' }))
    expect(askEachTime).toHaveBeenLastCalledWith('t1', false)
  })

  it('has no button before the first yes, and none with a hub that cannot do it', () => {
    const { rerender } = render(bar({ allowed: false, state: 'asked' }))
    expect(screen.queryByRole('button', { name: 'Ask me each time' })).toBeNull()
    rerender(bar({ each_time: true }))
    expect(screen.queryByRole('button', { name: 'Stop asking' })).toBeNull()
  })

  it('says why when the hub refuses', async () => {
    window.ostio = makeMockBridge({ askEachTime: async () => ({ ok: false, message: 'Not saved.', fix: 'Try again.' }) })
    render(bar({ allowed: true }))
    await userEvent.click(screen.getByRole('button', { name: 'Ask me each time' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved. Try again.')
  })
})
