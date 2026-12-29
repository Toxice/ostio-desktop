import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { engineBinary, hubArgs, withBundledCli } from './bundled'

let dir = ''
const exe = process.platform === 'win32' ? 'ostio.exe' : 'ostio'
function makeResources(withCli: boolean): string {
  dir = mkdtempSync(join(tmpdir(), 'ostio-res-'))
  mkdirSync(join(dir, 'bin'))
  if (withCli) writeFileSync(join(dir, 'bin', exe), '')
  return dir
}
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('which Ostio CLI the app runs', () => {
  it('takes the override first, then the bundled one, then the one on PATH', () => {
    const res = makeResources(true)
    expect(engineBinary({ OSTIO_CLI: '/my/ostio' }, res)).toBe('/my/ostio')
    expect(engineBinary({}, res)).toBe(join(res, 'bin', exe))
    rmSync(join(res, 'bin', exe))
    expect(engineBinary({}, res)).toBe('ostio')
    expect(engineBinary({}, undefined)).toBe('ostio')
  })

  it('starts the hub on another port when asked to', () => {
    expect(hubArgs({})).toEqual(['hub'])
    expect(hubArgs({ OSTIO_HUB_PORT: '17717' })).toEqual(['hub', '--port', '17717'])
  })

  it('puts the bundled one first on PATH, whatever the case of its name', () => {
    const res = makeResources(true)
    expect(withBundledCli({ Path: 'a', X: '1' }, res)).toEqual({
      Path: `${join(res, 'bin')}${delimiter}a`,
      X: '1'
    })
    rmSync(join(res, 'bin', exe))
    expect(withBundledCli({ Path: 'a' }, res)).toEqual({ Path: 'a' })
    // the CLI that the app runs, so that setup finds itself on the PATH
    expect(withBundledCli({ Path: 'a', OSTIO_CLI: join(res, 'my', exe) }, res)['Path']).toBe(
      `${join(res, 'my')}${delimiter}a`
    )
    expect(withBundledCli({ Path: 'a', OSTIO_CLI: 'ostio' }, res)['Path']).toBe('a')
  })
})
