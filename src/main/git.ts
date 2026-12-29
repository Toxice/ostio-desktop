import { execFile } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { cleanEnv } from './engine/find'
import type { ChangedFile, GitChangesResult } from '../shared/types'

const execFileAsync = promisify(execFile)

export const MAX_DIFF_BYTES = 2 * 1024 * 1024
const GIT_TIMEOUT_MS = 10_000
const GIT_MAX_BUFFER = 16 * 1024 * 1024
const BINARY_SNIFF_BYTES = 8192

async function runGit(folder: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(
    'git',
    ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args],
    {
      cwd: folder,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true,
      encoding: 'utf8',
      env: cleanEnv()
    }
  )
  return stdout
}

function inspectFile(absPath: string): { size: number; binary: boolean } {
  try {
    const st = statSync(absPath)
    if (!st.isFile()) return { size: 0, binary: false }
    const size = st.size
    const sampleSize = Math.min(size, BINARY_SNIFF_BYTES)
    if (sampleSize === 0) return { size, binary: false }
    const fd = openSync(absPath, 'r')
    try {
      const buf = Buffer.alloc(sampleSize)
      const bytesRead = readSync(fd, buf, 0, sampleSize, 0)
      for (let i = 0; i < bytesRead; i++) {
        if (buf[i] === 0) {
          return { size, binary: true }
        }
      }
      return { size, binary: false }
    } finally {
      closeSync(fd)
    }
  } catch {
    return { size: 0, binary: false }
  }
}

function resolveInside(folder: string, relPath: string): string | null {
  if (!relPath || isAbsolute(relPath)) return null
  const base = resolve(folder)
  const target = resolve(base, relPath)
  const rel = relative(base, target)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  return target
}

function mapPorcelainStatus(xy: string): ChangedFile['status'] {
  if (xy === '??') return 'new'
  if (xy.includes('R')) return 'renamed'
  if (xy.includes('D')) return 'deleted'
  if (xy.includes('A')) return 'added'
  return 'changed'
}

export async function changes(folder: string): Promise<GitChangesResult> {
  if (!folder || !existsSync(folder)) {
    return { kind: 'missing' }
  }

  let output: string
  try {
    output = await runGit(folder, ['status', '--porcelain=v1', '-z', '-uall'])
  } catch (err) {
    const msg =
      err && typeof err === 'object' && 'stderr' in err && typeof err.stderr === 'string'
        ? err.stderr
        : err instanceof Error
          ? err.message
          : 'Git failed.'
    if (/not a git repository/i.test(msg)) {
      return { kind: 'not-git' }
    }
    return { kind: 'error', message: msg.trim() || 'Could not read Git status.' }
  }

  const tokens = output.split('\0')
  const files: ChangedFile[] = []

  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i]
    if (!entry || entry.length < 4) continue
    const xy = entry.slice(0, 2)
    const filePath = entry.slice(3)
    const status = mapPorcelainStatus(xy)

    let oldPath: string | undefined
    if (xy.includes('R') || xy.includes('C')) {
      oldPath = tokens[i + 1] || undefined
      i++
    }

    const abs = resolveInside(folder, filePath)
    const meta =
      status === 'deleted' || !abs ? { size: 0, binary: false } : inspectFile(abs)

    files.push({
      path: filePath,
      ...(oldPath ? { oldPath } : {}),
      status,
      size: meta.size,
      binary: meta.binary
    })
  }

  return { kind: 'ok', files }
}

function buildNewFilePatch(relPath: string, content: string): string {
  const normalized = content.replace(/\r\n/g, '\n')
  const lines = normalized.length === 0 ? [] : normalized.endsWith('\n') ? normalized.slice(0, -1).split('\n') : normalized.split('\n')
  if (lines.length === 0) return ''
  const body = lines.map((line) => `+${line}`).join('\n')
  return `--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${lines.length} @@\n${body}\n`
}

async function hasHeadCommit(folder: string): Promise<boolean> {
  try {
    await runGit(folder, ['rev-parse', '--verify', 'HEAD'])
    return true
  } catch {
    return false
  }
}

export async function fileDiff(folder: string, filePath: string): Promise<string> {
  if (!folder || !existsSync(folder)) return ''
  const abs = resolveInside(folder, filePath)
  if (!abs) return ''

  if (existsSync(abs)) {
    const meta = inspectFile(abs)
    if (meta.binary || meta.size > MAX_DIFF_BYTES) {
      return ''
    }
  }

  const hasHead = await hasHeadCommit(folder)

  if (hasHead) {
    try {
      const diff = await runGit(folder, [
        'diff',
        'HEAD',
        '--no-ext-diff',
        '--no-textconv',
        '--',
        filePath
      ])
      if (diff.trim().length > 0) {
        return diff
      }
    } catch {
      // Fall through to untracked/new file handling
    }
  } else {
    // Repository with no commits yet: check staged diff first
    try {
      const staged = await runGit(folder, [
        'diff',
        '--cached',
        '--no-ext-diff',
        '--no-textconv',
        '--',
        filePath
      ])
      if (staged.trim().length > 0) {
        return staged
      }
    } catch {
      // Fall through
    }
  }

  // Untracked / new file
  if (existsSync(abs)) {
    try {
      const text = readFileSync(abs, 'utf8')
      return buildNewFilePatch(filePath, text)
    } catch {
      return ''
    }
  }

  return ''
}
