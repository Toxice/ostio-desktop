import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(__dirname, '../..')
const read = (name: string) => readFileSync(join(root, name), 'utf8')

describe('Ostio branding', () => {
  it('names the package and installer Ostio', () => {
    expect(JSON.parse(read('package.json'))).toMatchObject({ name: 'ostio', author: 'Ostio' })
    const builder = read('electron-builder.yml')
    expect(builder).toMatch(/^productName: Ostio\r?$/m)
    expect(builder).toMatch(/^appId: dev\.ostio\.desktop\r?$/m)
  })

  it('never shows the old name to the user', () => {
    const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.(tsx?|html|css)$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join('src', f))
    const left: string[] = []
    for (const file of [...files, 'THIRD_PARTY_LICENSES.md']) {
      for (const line of read(file).split(/\r?\n/)) {
        const shown = line
          .replaceAll('X-Actum-Hub', '')
          // The agents' share skill matches this sentence, so it changes together with the CLI plugins.
          .replaceAll('Share this session in Actum', '')
        if (/\bActum\b/.test(shown)) left.push(`${file}: ${line.trim()}`)
      }
    }
    expect(left).toEqual([])
  })
})
