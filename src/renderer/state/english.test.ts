import { describe, expect, it } from 'vitest'
import { NON_ENGLISH_NOTICE, readable } from './english'

describe('readable (English / RTL check)', () => {
  it('accepts plain English, punctuation, numbers, and code', () => {
    const sample = 'Which auth header does /sessions expect? (HTTP 401 -> retry)'
    expect(readable(sample)).toEqual({ ok: true, text: sample })
  })

  it('rejects every right-to-left script listed in internal/hub/look/clean.go', () => {
    const samples: Array<[string, string]> = [
      ['Hebrew', 'Hello שלום'],
      ['Arabic', 'Hello مرحبا'],
      ['Syriac', 'Hello ܫܠܡܐ'],
      ['Thaana', 'Hello ސަލާމް'],
      ['Nko', 'Hello ߒߞߏ'],
      ['Mandaic', 'Hello ࡀࡁ'],
      ['Samaritan', 'Hello ࠀࠁ'],
      ['Adlam', 'Hello 𞤀𞤁']
    ]

    for (const [script, text] of samples) {
      expect(readable(text), script).toEqual({
        ok: false,
        text: NON_ENGLISH_NOTICE
      })
    }
  })
})
