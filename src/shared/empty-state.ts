import type { EngineState } from './types'

export function emptyState(overrides: Partial<EngineState> = {}): EngineState {
  return {
    door: '',
    door_checked: false,
    agents: [],
    connections: [],
    requests: [],
    pending: [],
    reach: [],
    events: [],
    problems: [],
    icon: false,
    sessions: [],
    talks: [],
    remote: [],
    pending_sends: [],
    storage: [],
    ...overrides
  }
}
