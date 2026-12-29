import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

const root = resolve(__dirname, '../..')
const read = (name: string) => readFileSync(join(root, name), 'utf8')

describe('Ostio branding', () => {
  it('names the package and installer Ostio', () => {
    expect(JSON.parse(read('package.json'))).toMatchObject({ name: 'ostio', author: 'Ostio' })
    const builder = read('electron-builder.yml')
    expect(builder).toMatch(/^productName: Ostio\r?$/m)
    expect(builder).toMatch(/^appId: dev\.ostio\.desktop\r?$/m)
  })

  it('keeps the old name only in the repository address and where old data is taken over', () => {
    const files = ['src', 'test', 'scripts', '.github']
      .flatMap((dir) =>
        readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f))
      )
      .filter((f) => /\.(tsx?|html|css|mjs|yml)$/.test(f))
      .filter((f) => !['old.ts', 'brand.test.ts'].includes(basename(f)))
    const left: string[] = []
    for (const file of [...files, 'README.md', 'THIRD_PARTY_LICENSES.md', 'electron-builder.yml']) {
      for (const line of read(file).split(/\r?\n/)) {
        if (/actum/i.test(line.replace(/toxice\/actum/gi, ''))) left.push(`${file}: ${line.trim()}`)
      }
    }
    expect(left).toEqual([])
  })
})
