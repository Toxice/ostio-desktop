import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient, engineCan } from './client'
import { EngineError } from './find'
import { startFakeEngine, emptyState, type FakeEngine } from '../../../test/fake-engine'

const engines: FakeEngine[] = []
const tempDirs: string[] = []

afterEach(async () => {
  while (engines.length > 0) {
    const e = engines.pop()
    if (e) await e.stop()
  }
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()
    if (d) rmSync(d, { recursive: true, force: true })
  }
})

describe('engineCan', () => {
  it('returns false for 0.5.1 and older versions', () => {
    expect(engineCan('0.5.1')).toEqual({ files: false, delivery: false })
    expect(engineCan('ostio 0.5.1\n')).toEqual({ files: false, delivery: false })
    expect(engineCan('ostio 0.5.0')).toEqual({ files: false, delivery: false })
    expect(engineCan('0.4.9')).toEqual({ files: false, delivery: false })
    expect(engineCan('')).toEqual({ files: false, delivery: false })
  })

  it('returns true for newer versions and development builds', () => {
    expect(engineCan('0.5.2')).toEqual({ files: true, delivery: true })
    expect(engineCan('ostio 0.6.0')).toEqual({ files: true, delivery: true })
    expect(engineCan('ostio 1.0.0')).toEqual({ files: true, delivery: true })
    expect(engineCan('ostio dev')).toEqual({ files: true, delivery: true })
    expect(engineCan('ostio 0.5.1-dev')).toEqual({ files: true, delivery: true })
  })
})

describe('engine client', () => {
  it('calls GET /api/state and POST routes with X-Ostio-Hub and parses engine errors', async () => {
    const fake = await startFakeEngine({
      initialState: emptyState({ door: 'closed' }),
      onCall: (call) => {
        if (call.path === '/api/talks/t1/write') {
          return {
            status: 409,
            body: {
              error: {
                code: 'talk_paused',
                message: 'This conversation is paused.',
                fix: 'Select Continue to resume it.'
              }
            }
          }
        }
        return undefined
      }
    })
    engines.push(fake)

    const client = createClient(fake.dir)
    const state = await client.call<{ door: string }>('GET', '/api/state')
    expect(state.door).toBe('closed')
    expect(fake.calls[0].headers['x-ostio-hub']).toBe(fake.key)

    await expect(client.call('POST', '/api/talks/t1/write', { text: 'hello' })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof EngineError &&
        err.code === 'talk_paused' &&
        err.message === 'This conversation is paused.' &&
        err.fix === 'Select Continue to resume it.'
    )
  })

  it('never sends X-Ostio-Hub to a different server taking over the old port after engine stops', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ostio-takeover-'))
    tempDirs.push(dir)

    const fake = await startFakeEngine({ dir })
    const oldPort = fake.port
    const oldKey = fake.key

    const client = createClient(dir)
    // Confirm it works while fake engine is live
    await expect(client.call('GET', '/api/state')).resolves.toBeDefined()

    // Stop the fake engine (simulates crash: leave stale control.json behind!)
    await fake.stop()
    writeFileSync(join(dir, 'control.json'), JSON.stringify({ port: oldPort, key: oldKey }))

    // Start a plain imposter server on the exact same port
    const receivedHeaders: Array<Record<string, string | string[] | undefined>> = []
    const imposter = createServer((req: IncomingMessage, res: ServerResponse) => {
      receivedHeaders.push({ ...req.headers })
      res.statusCode = 200
      res.end('{}')
    })
    await new Promise<void>((resolvePromise, reject) => {
      imposter.once('error', reject)
      imposter.listen(oldPort, '127.0.0.1', () => resolvePromise())
    })

    try {
      await expect(client.call('GET', '/api/state')).rejects.toSatisfy(
        (err: unknown) => err instanceof EngineError && err.code === 'engine_stopped'
      )
      expect(receivedHeaders).toHaveLength(0)
    } finally {
      await new Promise<void>((resolvePromise) => imposter.close(() => resolvePromise()))
    }
  })

  it('rejects with unauthorized when the engine rejects the key with 401', async () => {
    const fake = await startFakeEngine({
      onCall: () => ({
        status: 401,
        body: { error: { code: 'unauthorized', message: 'Bad key', fix: 'Restart Ostio.' } }
      })
    })
    engines.push(fake)

    const client = createClient(fake.dir)
    await expect(client.call('GET', '/api/state')).rejects.toSatisfy(
      (err: unknown) => err instanceof EngineError && err.code === 'unauthorized'
    )
  })

  it('sends DELETE without a body', async () => {
    const fake = await startFakeEngine()
    engines.push(fake)
    await createClient(fake.dir).call('DELETE', '/api/sessions/x')
    expect(fake.calls).toHaveLength(1)
    expect(fake.calls[0]).toMatchObject({ method: 'DELETE', path: '/api/sessions/x', body: undefined })
  })
})
