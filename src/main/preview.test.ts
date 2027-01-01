import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { previewText } from './preview'

let dir: string
const file = (name: string, content: string | Buffer) => {
  const path = join(dir, name)
  writeFileSync(path, content)
  return path
}
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ostio-preview-'))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('previewText', () => {
  it('gives the text of a file', async () => {
    expect(await previewText(file('a.txt', 'hello שלום'))).toEqual({ ok: true, text: 'hello שלום' })
    expect(await previewText(file('empty.txt', ''))).toEqual({ ok: true, text: '' })
  })

  it('does not show a file with a zero byte as text', async () => {
    expect(await previewText(file('logo.png', Buffer.from([137, 80, 78, 71, 0, 1])))).toMatchObject({
      ok: false,
      message: 'This file is not text, so it cannot be shown here.'
    })
  })

  it('cuts a large file and says so', async () => {
    const size = 256 * 1024
    expect(await previewText(file('exact.txt', 'a'.repeat(size)))).not.toHaveProperty('cut')
    const res = await previewText(file('large.txt', 'a'.repeat(size + 1)))
    expect(res).toMatchObject({ ok: true, cut: true })
    expect(res.ok && res.text.length).toBe(size)
  })

  it('says when the file is gone', async () => {
    expect(await previewText(join(dir, 'gone.txt'))).toMatchObject({ ok: false, message: 'This file could not be read.' })
  })
})
