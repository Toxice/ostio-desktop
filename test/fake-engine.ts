import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { holdLock } from '../src/main/engine/lock'
import { emptyState } from '../src/shared/empty-state'
import type { EngineState } from '../src/shared/types'

export { emptyState }

// What the app may call. The real routes are in internal/hub of the CLI: control.go, talk_routes.go, file_routes.go.
const ROUTES = [
  /^GET \/api\/state$/,
  /^DELETE \/api\/sessions\/[^/]+$/,
  /^POST \/api\/talks\/[^/]+\/(allow|each|refuse|pause|go_on|delivery|write|take_back|ask)$/,
  /^POST \/api\/hold$/,
  /^POST \/api\/files\/pending\/[^/]+\/choose$/,
  /^POST \/api\/requests\/[^/]+\/(confirm|refuse)$/
]

export interface FakeEngineCall {
  method: string
  path: string
  body: unknown
  headers: Record<string, string | string[] | undefined>
}

export interface FakeEngineOptions {
  dir?: string
  port?: number
  key?: string
  initialState?: EngineState
  onCall?: (call: FakeEngineCall) => { status?: number; body?: unknown } | void
}

export interface FakeEngine {
  dir: string
  port: number
  key: string
  setState: (state: EngineState) => void
  calls: FakeEngineCall[]
  stop: () => Promise<void>
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function startFakeEngine(options: FakeEngineOptions = {}): Promise<FakeEngine> {
  const ownsDir = !options.dir
  const dir = options.dir ?? mkdtempSync(join(tmpdir(), 'ostio-fake-'))
  const key = options.key ?? randomBytes(16).toString('hex')
  let state: EngineState = options.initialState ?? emptyState()
  const calls: FakeEngineCall[] = []

  const releaseLock = holdLock(join(dir, 'hub.lock'))

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Ostio-Hub', '1')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')

    // As the real hub: whatever says it is a web page is refused.
    if (req.headers.origin !== undefined) {
      res.statusCode = 403
      res.end(JSON.stringify({ error: { code: 'forbidden_origin', message: 'Web page', fix: '' } }))
      return
    }

    const headerKey = req.headers['x-ostio-hub']
    if (headerKey !== key) {
      res.statusCode = 401
      res.end(
        JSON.stringify({
          error: { code: 'unauthorized', message: 'Unauthorized', fix: 'Reconnect to Ostio.' }
        })
      )
      return
    }

    const method = req.method ?? 'GET'
    const path = req.url ?? '/'
    const rawBody = method === 'GET' || method === 'HEAD' ? '' : await readBody(req)
    let parsedBody: unknown = undefined
    if (rawBody.length > 0) {
      try {
        parsedBody = JSON.parse(rawBody)
      } catch {
        res.statusCode = 400
        res.end(
          JSON.stringify({
            error: { code: 'validation_error', message: 'Invalid JSON', fix: 'Send valid JSON.' }
          })
        )
        return
      }
    }

    const call: FakeEngineCall = {
      method,
      path,
      body: parsedBody,
      headers: { ...req.headers }
    }
    calls.push(call)

    if (!ROUTES.some((route) => route.test(`${method} ${path}`))) {
      res.statusCode = 404
      res.end(
        JSON.stringify({
          error: { code: 'not_found', message: 'there is nothing here', fix: 'check the address' }
        })
      )
      return
    }

    if (options.onCall) {
      const override = options.onCall(call)
      if (override) {
        res.statusCode = override.status ?? 200
        res.end(JSON.stringify(override.body ?? {}))
        return
      }
    }

    if (method === 'GET') {
      res.statusCode = 200
      res.end(JSON.stringify(state))
      return
    }

    if (method === 'DELETE') {
      const id = decodeURIComponent(path.slice('/api/sessions/'.length))
      state = { ...state, sessions: state.sessions.filter((s) => s.id !== id) }
    }

    const [, talkId, op] = /^\/api\/talks\/([^/]+)\/(take_back|ask)$/.exec(path) ?? []
    if (op) {
      const change = op === 'ask' ? (parsedBody as { each_time: boolean }) : { allowed: false, allowed_at: undefined }
      state = { ...state, talks: state.talks.map((t) => (t.id === talkId ? { ...t, ...change } : t)) }
    }
    if (path === '/api/hold') state = { ...state, hold: (parsedBody as { on: boolean }).on }

    res.statusCode = 200
    res.end(JSON.stringify({}))
  })

  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', () => resolvePromise())
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    releaseLock()
    throw new Error('Fake engine did not bind to a TCP port')
  }
  const port = address.port

  writeFileSync(join(dir, 'control.json'), JSON.stringify({ port, key }))

  let stopped = false
  return {
    dir,
    port,
    key,
    setState(next: EngineState) {
      state = next
    },
    calls,
    async stop() {
      if (stopped) return
      stopped = true
      await new Promise<void>((resolvePromise) => {
        server.close(() => resolvePromise())
      })
      releaseLock()
      if (ownsDir) {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  }
}
