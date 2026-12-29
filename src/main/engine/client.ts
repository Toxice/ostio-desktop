import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { engineBinary } from './bundled'
import { cleanEnv, EngineError, findEngine } from './find'
import type { EngineCapabilities } from '../../shared/types'

const execFileAsync = promisify(execFile)

export function engineCan(versionOutput: string): EngineCapabilities {
  const trimmed = versionOutput.trim()
  if (!trimmed) {
    return { files: false, delivery: false }
  }

  const normalized = trimmed.replace(/^ostio\s+/i, '').trim()
  if (/(^|[-+.])dev\b/i.test(normalized) || normalized.toLowerCase() === 'dev') {
    return { files: true, delivery: true }
  }

  const match = normalized.match(/^v?(\d+)\.(\d+)\.(\d+)/)
  if (!match) {
    return { files: false, delivery: false }
  }

  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])

  const supported =
    major > 0 || (major === 0 && minor > 5) || (major === 0 && minor === 5 && patch > 1)

  return { files: supported, delivery: supported }
}

export async function detectEngineCapabilities(binary = engineBinary()): Promise<EngineCapabilities> {
  try {
    const { stdout } = await execFileAsync(binary, ['version'], {
      timeout: 3000,
      windowsHide: true,
      env: cleanEnv()
    })
    return engineCan(stdout)
  } catch {
    return { files: false, delivery: false }
  }
}

export type Method = 'GET' | 'POST' | 'DELETE'

export interface EngineClient {
  call<T = unknown>(method: Method, path: string, body?: unknown): Promise<T>
}

interface RawErrorEnvelope {
  error?: {
    code?: unknown
    message?: unknown
    fix?: unknown
  }
}

export function createClient(dir: string): EngineClient {
  return {
    async call<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
      // Re-verify hub.lock before every request so X-Ostio-Hub is never sent to a port hijacker.
      const endpoint = findEngine(dir)
      if (!endpoint) {
        throw new EngineError(
          'engine_stopped',
          'The Ostio hub is not running.',
          'Select Start again to start it.'
        )
      }

      const url = `http://127.0.0.1:${endpoint.port}${path}`

      const headers: Record<string, string> = {
        'X-Ostio-Hub': endpoint.key
      }
      let payload: string | undefined
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json'
        payload = JSON.stringify(body ?? {})
      }

      let response: Response
      try {
        response = await fetch(url, {
          method,
          headers,
          body: payload
        })
      } catch {
        throw new EngineError(
          'engine_stopped',
          'The Ostio hub is not running.',
          'Select Start again to start it.'
        )
      }

      if (response.headers.get('ostio-hub') !== '1') {
        throw new EngineError(
          'engine_stopped',
          'The Ostio hub is not running.',
          'Another program is using the port. Stop it or restart Ostio.'
        )
      }

      const text = await response.text()
      let parsed: unknown = {}
      if (text.trim().length > 0) {
        try {
          parsed = JSON.parse(text)
        } catch {
          throw new EngineError(
            'invalid_response',
            'The Ostio hub returned an unreadable response.',
            'Restart Ostio and try again.'
          )
        }
      }

      if (!response.ok) {
        const envelope = parsed as RawErrorEnvelope
        const errObj = envelope?.error
        const code =
          response.status === 401
            ? 'unauthorized'
            : typeof errObj?.code === 'string' && errObj.code
              ? errObj.code
              : `http_${response.status}`
        const message =
          typeof errObj?.message === 'string' && errObj.message
            ? errObj.message
            : response.status === 401
              ? 'The Ostio hub rejected the session key.'
              : `Request failed (${response.status}).`
        const fix =
          typeof errObj?.fix === 'string'
            ? errObj.fix
            : response.status === 401
              ? 'Select Start again to reconnect.'
              : ''
        throw new EngineError(code, message, fix)
      }

      return parsed as T
    }
  }
}
