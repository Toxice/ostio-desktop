import koffi from 'koffi'
import { closeSync, existsSync, openSync } from 'node:fs'

const GENERIC_READ = 0x80000000
const GENERIC_WRITE = 0x40000000
const FILE_SHARE_READ = 0x00000001
const FILE_SHARE_WRITE = 0x00000002
const OPEN_EXISTING = 3
const OPEN_ALWAYS = 4
const FILE_ATTRIBUTE_NORMAL = 0x00000080

const LOCKFILE_FAIL_IMMEDIATELY = 0x00000001
const LOCKFILE_EXCLUSIVE_LOCK = 0x00000002
const ERROR_LOCK_VIOLATION = 33
const ERROR_IO_PENDING = 997

const LOCK_EX = 2
const LOCK_NB = 4
const LOCK_UN = 8
const EINTR = 4
const EAGAIN_LINUX = 11
const EAGAIN_MAC = 35

interface Win32Api {
  CreateFileW: (
    fileName: string,
    desiredAccess: number,
    shareMode: number,
    securityAttrs: unknown,
    creationDisposition: number,
    flagsAndAttrs: number,
    templateFile: unknown
  ) => number | bigint
  LockFileEx: (
    handle: number | bigint,
    flags: number,
    reserved: number,
    low: number,
    high: number,
    overlapped: Buffer
  ) => boolean
  UnlockFileEx: (
    handle: number | bigint,
    reserved: number,
    low: number,
    high: number,
    overlapped: Buffer
  ) => boolean
  CloseHandle: (handle: number | bigint) => boolean
  GetLastError: () => number
}

interface PosixApi {
  flock: (fd: number, operation: number) => number
}

let cachedWin32: Win32Api | null = null
let cachedPosix: PosixApi | null = null

function getWin32(): Win32Api {
  if (cachedWin32) return cachedWin32
  const kernel32 = koffi.load('kernel32.dll')
  cachedWin32 = {
    CreateFileW: kernel32.func(
      'intptr __stdcall CreateFileW(str16 lpFileName, uint32 dwDesiredAccess, uint32 dwShareMode, void *lpSecurityAttributes, uint32 dwCreationDisposition, uint32 dwFlagsAndAttributes, void *hTemplateFile)'
    ),
    LockFileEx: kernel32.func(
      'bool __stdcall LockFileEx(intptr hFile, uint32 dwFlags, uint32 dwReserved, uint32 nNumberOfBytesToLockLow, uint32 nNumberOfBytesToLockHigh, void *lpOverlapped)'
    ),
    UnlockFileEx: kernel32.func(
      'bool __stdcall UnlockFileEx(intptr hFile, uint32 dwReserved, uint32 nNumberOfBytesToUnlockLow, uint32 nNumberOfBytesToUnlockHigh, void *lpOverlapped)'
    ),
    CloseHandle: kernel32.func('bool __stdcall CloseHandle(intptr hObject)'),
    GetLastError: kernel32.func('uint32 __stdcall GetLastError()')
  }
  return cachedWin32
}

function getPosix(): PosixApi {
  if (cachedPosix) return cachedPosix
  const libName = process.platform === 'darwin' ? 'libSystem.B.dylib' : 'libc.so.6'
  const libc = koffi.load(libName)
  cachedPosix = {
    flock: libc.func('int flock(int fd, int operation)')
  }
  return cachedPosix
}

function isInvalidHandle(handle: number | bigint): boolean {
  return handle === -1 || handle === -1n
}

export function isLocked(lockPath: string): boolean {
  if (!existsSync(lockPath)) return false

  if (process.platform === 'win32') {
    const win32 = getWin32()
    const handle = win32.CreateFileW(
      lockPath,
      GENERIC_READ | GENERIC_WRITE,
      FILE_SHARE_READ | FILE_SHARE_WRITE,
      null,
      OPEN_EXISTING,
      FILE_ATTRIBUTE_NORMAL,
      null
    )
    if (isInvalidHandle(handle)) {
      return false
    }

    const overlapped = Buffer.alloc(32)
    try {
      const acquired = win32.LockFileEx(
        handle,
        LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
        0,
        1,
        0,
        overlapped
      )
      if (acquired) {
        win32.UnlockFileEx(handle, 0, 1, 0, overlapped)
        return false
      }
      const err = win32.GetLastError()
      return err === ERROR_LOCK_VIOLATION || err === ERROR_IO_PENDING
    } finally {
      win32.CloseHandle(handle)
    }
  }

  const posix = getPosix()
  let fd: number
  try {
    fd = openSync(lockPath, 'r+')
  } catch {
    return false
  }
  try {
    const res = posix.flock(fd, LOCK_EX | LOCK_NB)
    if (res === 0) {
      posix.flock(fd, LOCK_UN)
      return false
    }
    const err = koffi.errno()
    const ewouldblock = process.platform === 'darwin' ? EAGAIN_MAC : EAGAIN_LINUX
    return err === ewouldblock || err === EINTR
  } finally {
    closeSync(fd)
  }
}

export function holdLock(lockPath: string): () => void {
  if (process.platform === 'win32') {
    const win32 = getWin32()
    const handle = win32.CreateFileW(
      lockPath,
      GENERIC_READ | GENERIC_WRITE,
      FILE_SHARE_READ | FILE_SHARE_WRITE,
      null,
      OPEN_ALWAYS,
      FILE_ATTRIBUTE_NORMAL,
      null
    )
    if (isInvalidHandle(handle)) {
      throw new Error(`CreateFileW failed for ${lockPath}: ${win32.GetLastError()}`)
    }
    const overlapped = Buffer.alloc(32)
    const acquired = win32.LockFileEx(
      handle,
      LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
      0,
      1,
      0,
      overlapped
    )
    if (!acquired) {
      const err = win32.GetLastError()
      win32.CloseHandle(handle)
      throw new Error(`LockFileEx failed for ${lockPath}: ${err}`)
    }
    let released = false
    return () => {
      if (released) return
      released = true
      win32.UnlockFileEx(handle, 0, 1, 0, overlapped)
      win32.CloseHandle(handle)
    }
  }

  const posix = getPosix()
  const fd = openSync(lockPath, 'a+')
  const res = posix.flock(fd, LOCK_EX | LOCK_NB)
  if (res !== 0) {
    const err = koffi.errno()
    closeSync(fd)
    throw new Error(`flock failed for ${lockPath}: ${err}`)
  }
  let released = false
  return () => {
    if (released) return
    released = true
    posix.flock(fd, LOCK_UN)
    closeSync(fd)
  }
}
