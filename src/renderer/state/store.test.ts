import { describe, expect, it } from 'vitest'
import { useStore } from './store'

describe('useStore', () => {
  it('preserves typed message drafts across stopped and running engine transitions', () => {
    useStore.getState().setConnection('running', { files: true, delivery: true })
    useStore.getState().setDraft('talk-1', 'Keep this draft while engine restarts')

    useStore.getState().setConnection('stopped', undefined, {
      code: 'engine_stopped',
      message: 'The Ostio hub is not running.',
      fix: 'Select Start again.'
    })
    expect(useStore.getState().drafts['talk-1']).toBe('Keep this draft while engine restarts')

    useStore.getState().setConnection('running')
    expect(useStore.getState().drafts['talk-1']).toBe('Keep this draft while engine restarts')
  })

  it('knows a new terminal before the list of terminals arrives, and never twice', () => {
    const terminal = {
      id: 't9',
      name: 'new_one',
      agent: 'Claude Code',
      folder: 'C:\\repo',
      state: 'running' as const,
      startedAt: 0
    }
    useStore.setState({ terminals: [] })
    useStore.getState().addTerminal(terminal)
    useStore.getState().addTerminal({ ...terminal, name: 'older copy' })
    expect(useStore.getState().terminals).toEqual([terminal])
  })
})
