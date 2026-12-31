import { describe, expect, it } from 'vitest'
import { delimiter } from 'node:path'
import { refreshPath, windowsPath, withNewFolders } from './path'

describe('the PATH of a program that was installed after the start', () => {
  it('adds only new folders, after the ones that are there', () => {
    expect(withNewFolders('C:\\a;C:\\B', 'c:\\A\\;C:\\new;;C:\\b;C:\\new', ';')).toBe(
      'C:\\a;C:\\B;C:\\new'
    )
    expect(withNewFolders('', 'C:\\new', ';')).toBe('C:\\new')
  })

  it('changes the environment in place, under the name that it has', () => {
    const env: NodeJS.ProcessEnv = { Path: 'one' }
    refreshPath(env, () => `one${delimiter}two`)
    expect(env).toEqual({ Path: `one${delimiter}two` })
  })

  it('leaves the environment alone when the system cannot be read', () => {
    const env: NodeJS.ProcessEnv = { PATH: 'one' }
    refreshPath(env, () => {
      throw new Error('no registry')
    })
    expect(env).toEqual({ PATH: 'one' })
  })

  it.runIf(process.platform === 'win32')('reads the real PATH of Windows, with its variables filled in', () => {
    const path = windowsPath()
    expect(path.toLowerCase()).toContain('\\system32')
    expect(path).not.toContain('%')
    expect(path).not.toContain('\0')
  })
})
