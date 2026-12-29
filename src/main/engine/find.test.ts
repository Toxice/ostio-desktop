import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isLocked, holdLock } from './lock'
import { cleanEnv, EngineError, findEngine, startEngine, STRIPPED_ENV_VARS } from './find'
import { startFakeEngine } from '../../../test/fake-engine'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ostio-find-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('lock and findEngine', () => {
  it('returns null when the folder does not exist', () => {
    const missing = join(tmpdir(), `ostio-missing-${Date.now()}-${Math.random()}`)
    expect(findEngine(missing)).toBeNull()
  })

  it('returns null when control.json exists without a held lock', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'hub.lock'), '')
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ port: 7717, key: 'secret-key' }))
    expect(isLocked(join(dir, 'hub.lock'))).toBe(false)
    expect(findEngine(dir)).toBeNull()
  })

  it('returns port and key when hub.lock is actively held', () => {
    const dir = makeTempDir()
    const lockPath = join(dir, 'hub.lock')
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ port: 7717, key: 'secret-key' }))

    const release = holdLock(lockPath)
    try {
      expect(isLocked(lockPath)).toBe(true)
      expect(findEngine(dir)).toEqual({ port: 7717, key: 'secret-key' })
    } finally {
      release()
    }

    expect(isLocked(lockPath)).toBe(false)
    expect(findEngine(dir)).toBeNull()
  })

  it('returns null when control.json is broken JSON even with a held lock', () => {
    const dir = makeTempDir()
    const lockPath = join(dir, 'hub.lock')
    writeFileSync(join(dir, 'control.json'), '{not json')

    const release = holdLock(lockPath)
    try {
      expect(findEngine(dir)).toBeNull()
    } finally {
      release()
    }
  })

  it('returns null when control.json has invalid port or empty key', () => {
    const dir = makeTempDir()
    const lockPath = join(dir, 'hub.lock')
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ port: 0, key: '' }))

    const release = holdLock(lockPath)
    try {
      expect(findEngine(dir)).toBeNull()
    } finally {
      release()
    }
  })
})

describe('cleanEnv and startEngine', () => {
  it('strips all agent session env vars from child environment', () => {
    const dirty: NodeJS.ProcessEnv = { PATH: '/usr/bin', NORMAL_VAR: 'keep' }
    for (const name of STRIPPED_ENV_VARS) {
      dirty[name] = 'should-remove'
    }
    const cleaned = cleanEnv(dirty)
    expect(cleaned['NORMAL_VAR']).toBe('keep')
    expect(cleaned['CLAUDE_CODE_SESSION_ID']).toBeUndefined()
    expect(cleaned['ANTIGRAVITY_CONVERSATION_ID']).toBeUndefined()
    expect(cleaned['TMUX_PANE']).toBeUndefined()
    for (const name of STRIPPED_ENV_VARS) {
      expect(cleaned[name]).toBeUndefined()
    }
  })

  it('rejects with EngineError(engine_missing) when ostio binary is missing', async () => {
    const dir = makeTempDir()
    await expect(
      startEngine(dir, { binary: 'definitely-nonexistent-ostio-bin-xyz', timeoutMs: 500 })
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof EngineError && err.code === 'engine_missing' && err.fix.length > 0
    })
  })
})

describe('startFakeEngine', () => {
  it('locks hub.lock, serves /api/state with auth, and unlocks on stop', async () => {
    const fake = await startFakeEngine()
    try {
      expect(findEngine(fake.dir)).toEqual({ port: fake.port, key: fake.key })

      const unauth = await fetch(`http://127.0.0.1:${fake.port}/api/state`)
      expect(unauth.status).toBe(401)
      expect(unauth.headers.get('ostio-hub')).toBe('1')

      const ok = await fetch(`http://127.0.0.1:${fake.port}/api/state`, {
        headers: { 'X-Ostio-Hub': fake.key }
      })
      expect(ok.status).toBe(200)
      const body = (await ok.json()) as { sessions: unknown[] }
      expect(Array.isArray(body.sessions)).toBe(true)
    } finally {
      await fake.stop()
    }

    expect(findEngine(fake.dir)).toBeNull()
  })
})
