import { EngineError } from './find'
import type { Connection, EngineState, Message, Talk } from '../../shared/types'

export const FAST_POLL_MS = 500
export const SLOW_POLL_MS = 2500

export function hasWaiting(state: EngineState | null): boolean {
  if (!state) return false
  if (state.requests.length > 0) return true
  if ((state.pending_sends?.length ?? 0) > 0) return true
  for (const talk of state.talks) {
    for (const msg of talk.messages) {
      if (msg.state === 'held') return true
    }
  }
  return false
}

export function nextPollDelay(focused: boolean, state: EngineState | null): number {
  return focused || hasWaiting(state) ? FAST_POLL_MS : SLOW_POLL_MS
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    return false
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false
    }
    return true
  }
  const objA = a as Record<string, unknown>
  const objB = b as Record<string, unknown>
  const keysA = Object.keys(objA)
  const keysB = Object.keys(objB)
  if (keysA.length !== keysB.length) return false
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, k)) return false
    if (!deepEqual(objA[k], objB[k])) return false
  }
  return true
}

function mergeArrayById<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const prevById = new Map<string, T>()
  for (const item of prev) prevById.set(item.id, item)

  let changed = prev.length !== next.length
  const result: T[] = new Array(next.length)
  for (let i = 0; i < next.length; i++) {
    const incoming = next[i]
    const existing = prevById.get(incoming.id)
    if (existing && deepEqual(existing, incoming)) {
      result[i] = existing
      if (prev[i] !== existing) changed = true
    } else {
      result[i] = incoming
      changed = true
    }
  }
  return changed ? result : prev
}

function mergeTalks(prev: Talk[], next: Talk[]): Talk[] {
  const prevById = new Map<string, Talk>()
  for (const talk of prev) prevById.set(talk.id, talk)

  let changed = prev.length !== next.length
  const result: Talk[] = new Array(next.length)
  for (let i = 0; i < next.length; i++) {
    const incoming = next[i]
    const existing = prevById.get(incoming.id)
    if (!existing) {
      result[i] = incoming
      changed = true
      continue
    }
    const mergedMessages: Message[] = mergeArrayById(existing.messages, incoming.messages)
    const metaEqual =
      existing.a === incoming.a &&
      existing.b === incoming.b &&
      existing.state === incoming.state &&
      existing.each_time === incoming.each_time &&
      existing.allowed === incoming.allowed &&
      existing.allowed_at === incoming.allowed_at &&
      existing.stopped === incoming.stopped &&
      existing.after_turn_only === incoming.after_turn_only &&
      existing.hour === incoming.hour

    if (metaEqual && mergedMessages === existing.messages) {
      result[i] = existing
      if (prev[i] !== existing) changed = true
    } else {
      result[i] = { ...incoming, messages: mergedMessages }
      changed = true
    }
  }
  return changed ? result : prev
}

function mergeSlice<T>(prev: T, next: T): T {
  return deepEqual(prev, next) ? prev : next
}

export function mergeState(prev: EngineState | null, next: EngineState): EngineState {
  if (!prev) return next

  const sessions = mergeArrayById(prev.sessions, next.sessions)
  const talks = mergeTalks(prev.talks, next.talks)
  const requests = mergeArrayById(prev.requests, next.requests)
  const pendingSends = mergeArrayById(prev.pending_sends ?? [], next.pending_sends ?? [])
  const remote = mergeSlice(prev.remote, next.remote)
  const storage = mergeSlice(prev.storage ?? [], next.storage ?? [])
  const agents = mergeSlice(prev.agents, next.agents)
  const connections = mergeSlice(prev.connections, next.connections)
  const pending = mergeSlice(prev.pending, next.pending)
  const reach = mergeSlice(prev.reach, next.reach)
  const events = mergeSlice(prev.events, next.events)
  const problems = mergeSlice(prev.problems, next.problems)

  const unchanged =
    prev.door === next.door &&
    prev.door_checked === next.door_checked &&
    sessions === prev.sessions &&
    talks === prev.talks &&
    requests === prev.requests &&
    pendingSends === (prev.pending_sends ?? []) &&
    remote === prev.remote &&
    storage === (prev.storage ?? []) &&
    agents === prev.agents &&
    connections === prev.connections &&
    pending === prev.pending &&
    reach === prev.reach &&
    events === prev.events &&
    problems === prev.problems &&
    prev.hold === next.hold

  if (unchanged) return prev

  return {
    door: next.door,
    door_checked: next.door_checked,
    sessions,
    talks,
    requests,
    pending_sends: pendingSends,
    remote,
    storage,
    agents,
    connections,
    pending,
    reach,
    events,
    problems,
    ...(next.hold === undefined ? {} : { hold: next.hold })
  }
}

export interface PollerOptions {
  fetchState: () => Promise<EngineState>
  isFocused: () => boolean
  onState: (state: EngineState) => void
  onConnection: (
    connection: Connection,
    error?: { code: string; message: string; fix: string }
  ) => void
}

export interface Poller {
  start: () => void
  stop: () => void
  triggerNow: () => Promise<void>
  reschedule: () => void
  getLastState: () => EngineState | null
  getConnection: () => Connection
  setConnection: (
    connection: Connection,
    error?: { code: string; message: string; fix: string }
  ) => void
}

export function createPoller(options: PollerOptions): Poller {
  let running = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastState: EngineState | null = null
  let connection: Connection = 'starting'
  let inFlight: Promise<void> | null = null

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const updateConnection = (
    next: Connection,
    error?: { code: string; message: string; fix: string }
  ) => {
    if (connection !== next || (next === 'stopped' && error)) {
      connection = next
      options.onConnection(next, error)
    }
  }

  const scheduleNext = () => {
    clearTimer()
    if (!running) return
    const delay = nextPollDelay(options.isFocused(), lastState)
    timer = setTimeout(() => {
      void pollOnce()
    }, delay)
  }

  const pollOnce = async (): Promise<void> => {
    if (inFlight) {
      await inFlight
      return
    }
    clearTimer()

    const work = (async () => {
      try {
        const fresh = await options.fetchState()
        updateConnection('running')
        const merged = mergeState(lastState, fresh)
        if (merged !== lastState) {
          lastState = merged
          options.onState(merged)
        }
      } catch (err) {
        if (err instanceof EngineError) {
          updateConnection('stopped', {
            code: err.code,
            message: err.message,
            fix: err.fix
          })
        } else {
          updateConnection('stopped', {
            code: 'engine_stopped',
            message: 'The Ostio hub is not running.',
            fix: 'Select Start again to start it.'
          })
        }
      } finally {
        inFlight = null
        scheduleNext()
      }
    })()

    inFlight = work
    await work
  }

  return {
    start() {
      if (running) return
      running = true
      void pollOnce()
    },
    stop() {
      running = false
      clearTimer()
    },
    async triggerNow() {
      clearTimer()
      await pollOnce()
    },
    reschedule() {
      if (!running || inFlight) return
      scheduleNext()
    },
    getLastState: () => lastState,
    getConnection: () => connection,
    setConnection: updateConnection
  }
}
