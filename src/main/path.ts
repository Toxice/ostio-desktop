import koffi from 'koffi'
import { delimiter } from 'node:path'

// Predefined registry keys, sign-extended to 64 bits as Windows declares them
const HKEY_LOCAL_MACHINE = 0xffffffff80000002n
const HKEY_CURRENT_USER = 0xffffffff80000001n
const RRF_RT_REG_SZ = 0x2 // a REG_EXPAND_SZ comes back with its variables filled in

type RegGetValueW = (
  key: bigint,
  subKey: string,
  value: string,
  flags: number,
  type: null,
  data: Buffer | null,
  size: number[]
) => number

let regGetValue: RegGetValueW | null = null

function readPath(key: bigint, subKey: string): string {
  regGetValue ??= koffi
    .load('advapi32.dll')
    .func(
      'int32 __stdcall RegGetValueW(uintptr hkey, str16 lpSubKey, str16 lpValue, uint32 dwFlags, void *pdwType, void *pvData, _Inout_ uint32 *pcbData)'
    ) as RegGetValueW
  const size = [0]
  if (regGetValue(key, subKey, 'Path', RRF_RT_REG_SZ, null, null, size) !== 0) return ''
  const data = Buffer.alloc(size[0])
  if (regGetValue(key, subKey, 'Path', RRF_RT_REG_SZ, null, data, size) !== 0) return ''
  return data.toString('utf16le', 0, size[0]).replace(/\0.*$/s, '')
}

/** What a new terminal would get: the PATH of the computer, then the one of the user. */
export function windowsPath(): string {
  return [
    readPath(HKEY_LOCAL_MACHINE, 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'),
    readPath(HKEY_CURRENT_USER, 'Environment')
  ].join(';')
}

export function withNewFolders(current: string, latest: string, separator = delimiter): string {
  const same = (dir: string) => dir.replace(/[\\/]+$/, '').toLowerCase()
  const dirs = current.split(separator).filter(Boolean)
  const known = new Set(dirs.map(same))
  for (const dir of latest.split(separator)) {
    if (!dir || known.has(same(dir))) continue
    known.add(same(dir))
    dirs.push(dir)
  }
  return dirs.join(separator)
}

/**
 * A program keeps the PATH that it started with, so an agent installed later stays unknown to it.
 * Other systems keep no PATH outside the shell, so there is nothing to read there.
 */
export function refreshPath(
  env: NodeJS.ProcessEnv = process.env,
  read: (() => string) | null = process.platform === 'win32' ? windowsPath : null
): void {
  if (!read) return
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  try {
    env[key] = withNewFolders(env[key] ?? '', read())
  } catch {
    // The PATH of the start still works
  }
}
