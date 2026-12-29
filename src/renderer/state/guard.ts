export const READING_WAIT_MS = 1000
export const RAPID_PRESS_MS = 150

export type GuardAction = 'allow' | 'each'
export type GuardResult = 'wait' | 'confirm' | 'send'

export interface Guard {
  readonly ids: readonly string[]
  readonly risky: boolean
  readonly reachedEnd: boolean
  readonly waitSince: number | null
  readonly lastPressAt: number | null
  readonly confirmedAction: GuardAction | null
}

export interface GuardPressOutcome {
  guard: Guard
  result: GuardResult
  seen: string[]
}

export function newGuard(ids: readonly string[], risky: boolean, _now: number): Guard {
  return {
    ids: [...ids],
    risky,
    reachedEnd: false,
    waitSince: null,
    lastPressAt: null,
    confirmedAction: null
  }
}

export function seenToEnd(g: Guard, now: number): Guard {
  if (g.reachedEnd && g.waitSince !== null) {
    return g
  }
  return {
    ...g,
    reachedEnd: true,
    waitSince: now
  }
}

export function contentChanged(g: Guard, ids: readonly string[], _now: number): Guard {
  return {
    ids: [...ids],
    risky: g.risky,
    reachedEnd: false,
    waitSince: null,
    lastPressAt: null,
    confirmedAction: null
  }
}

export function canPress(g: Guard, now: number): boolean {
  return g.reachedEnd && g.waitSince !== null && now - g.waitSince >= READING_WAIT_MS
}

export function press(
  g: Guard,
  action: GuardAction,
  now: number,
  repeat: boolean
): GuardPressOutcome {
  const seen = [...g.ids]

  if (repeat) {
    const next: Guard = {
      ...g,
      waitSince: g.reachedEnd ? now : null,
      lastPressAt: now
    }
    return { guard: next, result: 'wait', seen }
  }

  if (g.lastPressAt !== null && now - g.lastPressAt < RAPID_PRESS_MS) {
    const next: Guard = {
      ...g,
      waitSince: g.reachedEnd ? now : null,
      lastPressAt: now
    }
    return { guard: next, result: 'wait', seen }
  }

  if (!canPress(g, now)) {
    return {
      guard: { ...g, lastPressAt: now },
      result: 'wait',
      seen
    }
  }

  if (g.risky && g.confirmedAction !== action) {
    const next: Guard = {
      ...g,
      confirmedAction: action,
      waitSince: now,
      lastPressAt: now
    }
    return { guard: next, result: 'confirm', seen }
  }

  return {
    guard: { ...g, lastPressAt: now },
    result: 'send',
    seen
  }
}
