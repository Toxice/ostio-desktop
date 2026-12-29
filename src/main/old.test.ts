import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { holdLock } from './engine/lock'
import { OLD_NAME, oldHubRuns, takeOverSettings } from './old'

let home = ''
function makeHome(): string {
  home = mkdtempSync(join(tmpdir(), 'ostio-old-'))
  mkdirSync(join(home, `.${OLD_NAME}`, 'hub'), { recursive: true })
  return home
}
afterEach(() => rmSync(home, { recursive: true, force: true }))

describe('taking over from the old version', () => {
  it('copies the old settings once and never over new ones', () => {
    const dir = makeHome()
    const to = join(dir, '.ostio', 'desktop-state.json')
    takeOverSettings(to, dir)
    expect(existsSync(to)).toBe(false)

    writeFileSync(join(dir, `.${OLD_NAME}`, 'desktop-state.json'), '{"zoom":1.2}')
    takeOverSettings(to, dir)
    expect(readFileSync(to, 'utf8')).toBe('{"zoom":1.2}')

    writeFileSync(to, '{"zoom":1.5}')
    takeOverSettings(to, dir)
    expect(readFileSync(to, 'utf8')).toBe('{"zoom":1.5}')
  })

  it('sees an old hub that still runs, until the data has moved', () => {
    const dir = makeHome()
    const hubDir = join(dir, '.ostio', 'hub')
    expect(oldHubRuns(hubDir, dir)).toBe(false)
    const release = holdLock(join(dir, `.${OLD_NAME}`, 'hub', 'hub.lock'))
    try {
      expect(oldHubRuns(hubDir, dir)).toBe(true)
      expect(oldHubRuns(join(dir, 'elsewhere'), dir)).toBe(false)
      mkdirSync(hubDir, { recursive: true })
      expect(oldHubRuns(hubDir, dir)).toBe(false)
    } finally {
      release()
    }
  })
})
