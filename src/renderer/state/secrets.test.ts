import { describe, expect, it } from 'vitest'
import { findSecrets } from './secrets'

// Put together here, so that no scanner takes them for real ones
const fake = (...parts: string[]) => parts.join('')
const marked = (text: string) => findSecrets(text).map((s) => text.slice(s.start, s.end))

describe('findSecrets', () => {
  it('marks the value after a name that says password, secret, token or key', () => {
    const value = fake('sample', '-only')
    expect(marked(`DB_HOST=localhost\nDB_PASSWORD=${value}\nDB_USER=shop`)).toEqual([value])
    expect(marked(`API_KEY: ${value}`)).toEqual([value])
    expect(marked(`{"CLIENT_SECRET": "${value} with a space", "a": 1}`)).toEqual([`${value} with a space`])
    expect(marked(`AUTH_TOKEN='${value}'`)).toEqual([value])
  })

  it('marks a lower case name only when its value looks like one', () => {
    const value = fake('abc', '12345', 'xyz')
    expect(marked(`password: ${value}`)).toEqual([value])
    expect(marked(`"apiKey": "${value}"`)).toEqual([value])
    expect(marked('password: string, token: string, apiKey: string')).toEqual([])
    expect(marked('max_tokens: 1000000000')).toEqual([])
  })

  it('marks a private key to its end, or to the end of the text', () => {
    const begin = fake('-----BEGIN RSA ', 'PRIVATE KEY-----')
    const end = fake('-----END RSA ', 'PRIVATE KEY-----')
    expect(marked(`here:\n${begin}\nabc\n${end}\nthanks`)).toEqual([`${begin}\nabc\n${end}`])
    expect(marked(`${begin}\nabc`)).toEqual([`${begin}\nabc`])
  })

  it('marks the known beginnings of keys, and a password in an address', () => {
    for (const start of ['sk-', 'ghp_', 'github_pat_', 'AKIA', 'xoxb-']) {
      const key = fake(start, 'A1b2C3d4', 'E5f6G7h8')
      expect(marked(`use ${key} here`)).toEqual([key])
      expect(marked(`use ${start}short here`)).toEqual([])
    }
    expect(marked(fake('postgres://shop:', 'pass', '@localhost/db'))).toEqual(['pass'])
  })

  it('leaves ordinary text alone', () => {
    for (const text of [
      'DB_PASSWORD=',
      'DB_PASSWORD=\nDB_USER=shop',
      'DB_PASSWORD=$DB_PASSWORD',
      'keyboard: qwerty',
      'KEYBOARD=us',
      'commit 8f14e45fceea167a5a36dedd4bea2543f5c0a7b1',
      'id 123e4567-e89b-12d3-a456-426614174000',
      'The key: use the new name.',
      'https://example.com:8080/path'
    ]) {
      expect(marked(text), text).toEqual([])
    }
  })

  it('gives each place once, in order', () => {
    const key = fake('sk-', 'A1b2C3d4E5f6G7h8')
    expect(marked(`B_TOKEN=x1\nA_KEY=${key}`)).toEqual(['x1', key])
  })

  it('is fast for a long text without a finding', () => {
    for (const text of ['a'.repeat(16_384), 'a '.repeat(8192), 'KEY'.repeat(5461), '://a'.repeat(4096), ' '.repeat(16_384)]) {
      const start = performance.now()
      findSecrets(text)
      expect(performance.now() - start).toBeLessThan(50)
    }
  })
})
