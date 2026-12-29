import { describe, expect, it } from 'vitest'
import { terminalTheme } from './terminal-theme'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255
  ]
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  )
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

const ANSI_KEYS = [
  'foreground',
  'black',
  'brightBlack',
  'red',
  'brightRed',
  'green',
  'brightGreen',
  'yellow',
  'brightYellow',
  'blue',
  'brightBlue',
  'magenta',
  'brightMagenta',
  'cyan',
  'brightCyan',
  'white',
  'brightWhite'
] as const

describe('terminalTheme', () => {
  it('meets at least 4.5:1 contrast for every color except dark black', () => {
    for (const mode of ['dark', 'light'] as const) {
      const theme = terminalTheme(mode)
      expect(theme.background).toBeDefined()
      const bg = theme.background!

      for (const key of ANSI_KEYS) {
        if (mode === 'dark' && key === 'black') continue
        const color = theme[key]
        expect(color, `${mode}.${key}`).toBeDefined()
        const ratio = contrast(color!, bg)
        expect(ratio, `${mode}: ${key} (${color}) on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
