import { describe, expect, it } from 'vitest'
import { canPress, contentChanged, newGuard, press, seenToEnd } from './guard'

describe('reading guard (ADR 0001)', () => {
  it('returns wait when not scrolled to the end', () => {
    const g = newGuard(['m1'], false, 0)
    expect(canPress(g, 2000)).toBe(false)
    const res = press(g, 'allow', 2000, false)
    expect(res.result).toBe('wait')
    expect(res.seen).toEqual(['m1'])
  })

  it('waits until 1000ms after reaching the end before sending', () => {
    let g = newGuard(['m1', 'm2'], false, 0)
    g = seenToEnd(g, 0)

    expect(canPress(g, 999)).toBe(false)
    const early = press(g, 'allow', 999, false)
    expect(early.result).toBe('wait')

    // At 1000ms (with no rapid repeat < 150ms), canPress is true and press sends
    const fresh = seenToEnd(newGuard(['m1', 'm2'], false, 0), 0)
    expect(canPress(fresh, 1000)).toBe(true)
    const ready = press(fresh, 'allow', 1000, false)
    expect(ready.result).toBe('send')
    expect(ready.seen).toEqual(['m1', 'm2'])
  })

  it('never sends on a held-down key (repeat: true)', () => {
    const g = seenToEnd(newGuard(['m1'], false, 0), 0)
    const res = press(g, 'allow', 1500, true)
    expect(res.result).toBe('wait')
  })

  it('restarts the 1-second wait when two presses happen less than 150ms apart', () => {
    let g = seenToEnd(newGuard(['m1'], false, 0), 0)

    // First early press at 500ms
    const p1 = press(g, 'allow', 500, false)
    expect(p1.result).toBe('wait')
    g = p1.guard

    // Second press 100ms later (< 150ms) at 600ms -> restarts the 1000ms timer from 600ms!
    const p2 = press(g, 'allow', 600, false)
    expect(p2.result).toBe('wait')
    g = p2.guard

    // At 1000ms (original deadline) and 1599ms -> still wait!
    expect(canPress(g, 1000)).toBe(false)
    expect(canPress(g, 1599)).toBe(false)
    expect(press(g, 'allow', 1599, false).result).toBe('wait')

    // At 1600ms -> ready to send!
    expect(canPress(g, 1600)).toBe(true)
    const p3 = press(g, 'allow', 1600, false)
    expect(p3.result).toBe('send')
    expect(p3.seen).toEqual(['m1'])
  })

  it('requires a second confirmation 1000ms later when risky is true', () => {
    let g = seenToEnd(newGuard(['m1'], true, 0), 0)

    const first = press(g, 'allow', 1000, false)
    expect(first.result).toBe('confirm')
    g = first.guard

    expect(canPress(g, 1999)).toBe(false)
    const tooSoon = press(g, 'allow', 1999, false)
    expect(tooSoon.result).toBe('wait')

    // Wait full 1000ms from confirm without rapid re-pressing
    expect(canPress(g, 2000)).toBe(true)
    const second = press(g, 'allow', 2000, false)
    expect(second.result).toBe('send')
    expect(second.seen).toEqual(['m1'])
  })

  it('requires separate confirmation when switching from allow to each on a risky session', () => {
    let g = seenToEnd(newGuard(['m1'], true, 0), 0)

    const confirmAllow = press(g, 'allow', 1000, false)
    expect(confirmAllow.result).toBe('confirm')
    g = confirmAllow.guard

    // Switching action to 'each' at 2000ms asks for its own confirmation!
    const switchEach = press(g, 'each', 2000, false)
    expect(switchEach.result).toBe('confirm')
    g = switchEach.guard

    expect(canPress(g, 2999)).toBe(false)
    expect(canPress(g, 3000)).toBe(true)
    const confirmEach = press(g, 'each', 3000, false)
    expect(confirmEach.result).toBe('send')
    expect(confirmEach.seen).toEqual(['m1'])
  })

  it('restarts the wait and requires reaching the end again on contentChanged', () => {
    let g = seenToEnd(newGuard(['m1'], false, 0), 0)
    expect(canPress(g, 1000)).toBe(true)

    g = contentChanged(g, ['m1', 'm2'], 1200)
    expect(canPress(g, 3000)).toBe(false)
    expect(press(g, 'allow', 3000, false).result).toBe('wait')

    g = seenToEnd(g, 3000)
    expect(canPress(g, 3999)).toBe(false)
    expect(canPress(g, 4000)).toBe(true)
    const sent = press(g, 'allow', 4000, false)
    expect(sent.result).toBe('send')
    expect(sent.seen).toEqual(['m1', 'm2'])
  })

  it('preserves exact seen IDs given to the guard without external mutation', () => {
    const input = ['m1', 'm2']
    const g = seenToEnd(newGuard(input, false, 0), 0)
    input.push('m3')

    const res = press(g, 'allow', 1000, false)
    expect(res.result).toBe('send')
    expect(res.seen).toEqual(['m1', 'm2'])
  })
})
