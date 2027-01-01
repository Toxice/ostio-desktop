import { describe, expect, it } from 'vitest'
import { isOld, remarkText, type Remark } from './remarks'

const r1: Remark = { id: '1', path: 'src/orders.js', line: 8, code: '  export function listOrders(', text: 'Limit pageSize to 100.' }
const r2: Remark = { id: '2', path: 'test/orders.test.js', line: 10, code: 'expect(result.total)', text: 'Test the last page.' }

describe('remarks', () => {
  it('are one line of text, and say which of them are about an older version', () => {
    const now = (r: Remark) => (r === r1 ? r1.code : 'other code')
    expect(remarkText([r1, r2], now)).toBe(
      'Please fix these 2 points: src/orders.js:8 `export function listOrders(` Limit pageSize to 100. | test/orders.test.js:10 `expect(result.total)` Test the last page. (written about an older version of this line)'
    )
    expect(remarkText([r1], now)).toBe(
      'Please fix this point: src/orders.js:8 `export function listOrders(` Limit pageSize to 100.'
    )
  })

  it('hold no line break and no control character, which a terminal would act on', () => {
    const text = remarkText([{ ...r1, code: 'a\x1b[201~\rb', text: 'one\n\ntwo\u202E' }], () => 'a\x1b[201~\rb')
    expect(text).toBe('Please fix this point: src/orders.js:8 `a [201~ b` one two')
  })

  it('say that a line was removed, and cut a very long line', () => {
    expect(remarkText([{ ...r2, deleted: true }], (r) => r.code)).toContain('test/orders.test.js:10 (removed line) `')
    expect(remarkText([{ ...r1, code: 'x'.repeat(5000) }], (r) => r.code).length).toBeLessThan(400)
  })

  it('are old when the code differs or the line is gone', () => {
    expect(isOld(r1, r1.code)).toBe(false)
    expect(isOld(r1, 'changed code')).toBe(true)
    expect(isOld(r1, null)).toBe(true)
  })
})
