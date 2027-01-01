import { describe, expect, it } from 'vitest'
import { clock, when } from './time'

describe('time of a message', () => {
  const at = (day: number, h: number, min: number) => new Date(2026, 11, day, h, min).toISOString()
  const now = new Date(2026, 11, 31, 14, 20).getTime()

  it('is the clock today, and has the day before that', () => {
    expect(clock(at(31, 9, 5))).toBe('09:05')
    expect(when(at(31, 9, 5), now)).toBe('09:05')
    expect(when(at(30, 13, 58), now)).toBe('30 December, 13:58')
    expect(when('not a date', now)).toBe('')
  })
})
