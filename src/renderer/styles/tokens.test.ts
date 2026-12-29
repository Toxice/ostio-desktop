import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const rendererDir = resolve(__dirname, '..')
const tokensPath = resolve(__dirname, 'tokens.css')

function parseThemeBlock(css: string, theme: 'dark' | 'light'): Record<string, string> {
  const pattern = new RegExp(`\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`, 'm')
  const match = css.match(pattern)
  if (!match) return {}
  const vars: Record<string, string> = {}
  const varRe = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g
  let m: RegExpExecArray | null
  while ((m = varRe.exec(match[1])) !== null) {
    vars[m[1]] = m[2].trim()
  }
  return vars
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  return [r, g, b]
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  )
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(fg: string, bg: string): number {
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

function walkFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      out.push(...walkFiles(full))
    } else {
      out.push(full)
    }
  }
  return out
}

const EXPECTED_COLOR_TOKENS = [
  '--surface-canvas',
  '--surface-rail',
  '--surface-raised',
  '--surface-hover',
  '--surface-selected',
  '--border-line',
  '--border-control',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--action-fill',
  '--action-text',
  '--focus-ring',
  '--needs-fill',
  '--needs-on-fill',
  '--needs-surface',
  '--needs-text',
  '--status-working',
  '--status-broken',
  '--status-broken-surface',
  '--diff-add',
  '--diff-add-word',
  '--diff-delete',
  '--diff-delete-word'
]

describe('design tokens', () => {
  it('defines the exact same color token set in both dark and light themes', () => {
    const css = readFileSync(tokensPath, 'utf8')
    const dark = parseThemeBlock(css, 'dark')
    const light = parseThemeBlock(css, 'light')

    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort())
    expect(Object.keys(dark).sort()).toEqual([...EXPECTED_COLOR_TOKENS].sort())
  })

  it('meets WCAG contrast minimums for text, status, needs, control borders, and button fills', () => {
    const css = readFileSync(tokensPath, 'utf8')
    const surfaces = [
      '--surface-canvas',
      '--surface-rail',
      '--surface-raised',
      '--surface-hover',
      '--surface-selected',
      '--needs-surface'
    ]
    const foregrounds = [
      '--text-primary',
      '--text-secondary',
      '--text-muted',
      '--needs-text',
      '--status-working',
      '--status-broken'
    ]

    for (const theme of ['dark', 'light'] as const) {
      const vars = parseThemeBlock(css, theme)
      for (const fg of foregrounds) {
        for (const bg of surfaces) {
          const ratio = contrast(vars[fg], vars[bg])
          expect(ratio, `${theme}: ${fg} (${vars[fg]}) on ${bg} (${vars[bg]})`).toBeGreaterThanOrEqual(4.5)
        }
      }

      for (const bg of surfaces) {
        const ratio = contrast(vars['--border-control'], vars[bg])
        expect(
          ratio,
          `${theme}: --border-control (${vars['--border-control']}) on ${bg} (${vars[bg]})`
        ).toBeGreaterThanOrEqual(3.0)
      }

      expect(contrast(vars['--action-text'], vars['--action-fill'])).toBeGreaterThanOrEqual(6.4)
      expect(contrast(vars['--needs-on-fill'], vars['--needs-fill'])).toBeGreaterThanOrEqual(6.4)
    }
  })

  it('forbids raw hex colors in src/renderer outside tokens.css and terminal-theme.ts', () => {
    const files = walkFiles(rendererDir)
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/g
    const violations: string[] = []

    for (const file of files) {
      const normalized = file.replace(/\\/g, '/')
      if (
        normalized.endsWith('/styles/tokens.css') ||
        normalized.endsWith('/terminal-theme.ts') ||
        /\.test\.tsx?$/.test(normalized)
      ) {
        continue
      }
      if (!/\.(css|ts|tsx)$/.test(normalized)) continue
      const content = readFileSync(file, 'utf8')
      const matches = content.match(hexPattern)
      if (matches) {
        violations.push(`${normalized}: ${matches.join(', ')}`)
      }
    }

    expect(violations).toEqual([])
  })
})
