import type { Message, Session, Talk } from './types'

// For tests only. Here because both tsconfig projects include src/shared.

export function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'claude:1',
    agent: 'Claude Code',
    name: 'api_work',
    folder: 'C:\\repo\\api',
    status: 'working',
    asks: false,
    blind: false,
    seen: '2026-12-29T10:00:00Z',
    ...overrides
  }
}

export function makeTalk(overrides: Partial<Talk> = {}): Talk {
  return {
    id: 't1',
    a: 'auth_fix',
    b: 'api_work',
    state: 'open',
    each_time: false,
    stopped: false,
    hour: 1,
    messages: [],
    ...overrides
  }
}

export function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'm1',
    from: 'auth_fix',
    text: 'hi',
    at: '2026-12-29T10:00:00Z',
    state: 'read',
    ...overrides
  }
}
