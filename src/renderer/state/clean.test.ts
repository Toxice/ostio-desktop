import { describe, expect, it } from 'vitest'
import { cleanText } from './clean'

describe('cleanText', () => {
  it('keeps text in every script, with line breaks, emoji and joiners', () => {
    for (const text of [
      'Which auth header does /sessions expect?\n(HTTP 401 -> retry)',
      'שלום עולם, run npm test',
      'مرحبا',
      'می\u200cخواهم',
      '👩\u200d💻'
    ]) {
      expect(cleanText(text)).toBe(text)
    }
  })

  it('removes every invisible character that changes text direction', () => {
    const controls = [
      0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069
    ]
    for (const code of controls) {
      const char = String.fromCodePoint(code)
      expect(cleanText(`a${char}b${char}`), code.toString(16)).toBe('ab')
    }
  })
})
