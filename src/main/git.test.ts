import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { changes, fileDiff, MAX_DIFF_BYTES } from './git'

const tempDirs: string[] = []

function makeDir(prefix = 'ostio-git-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd,
    stdio: 'ignore',
    windowsHide: true
  })
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('git changes and fileDiff', () => {
  it('returns missing for a deleted folder and not-git for a plain folder', async () => {
    const missing = join(tmpdir(), `ostio-missing-dir-${Date.now()}`)
    expect(await changes(missing)).toEqual({ kind: 'missing' })

    const plain = makeDir('ostio-plain-')
    expect(await changes(plain)).toEqual({ kind: 'not-git' })
  })

  it('handles repositories with no commits yet', async () => {
    const repo = makeDir('ostio-unborn-')
    git(repo, ['init'])
    writeFileSync(join(repo, 'first.txt'), 'hello world\n', 'utf8')

    const res = await changes(repo)
    expect(res.kind).toBe('ok')
    if (res.kind === 'ok') {
      expect(res.files).toHaveLength(1)
      expect(res.files[0].path).toBe('first.txt')
      expect(res.files[0].status).toBe('new')
    }

    const diff = await fileDiff(repo, 'first.txt')
    expect(diff).toContain('+hello world')
  })

  it('handles spaces, non-English letters, renamed, deleted, new, binary, and >2MB files', async () => {
    const repo = makeDir('ostio-repo-')
    git(repo, ['init'])

    writeFileSync(join(repo, 'keep me.txt'), 'line 1\nline 2\n', 'utf8')
    writeFileSync(join(repo, 'to-rename.txt'), 'same content for rename detection\n', 'utf8')
    writeFileSync(join(repo, 'to-delete.txt'), 'bye\n', 'utf8')
    git(repo, ['add', '.'])
    git(repo, ['commit', '-m', 'init'])

    // Modify file with space in name
    writeFileSync(join(repo, 'keep me.txt'), 'line 1\nline 2 edited\n', 'utf8')
    // Rename file (staged so porcelain shows R)
    git(repo, ['mv', 'to-rename.txt', 'renamed file.txt'])
    // Delete file
    unlinkSync(join(repo, 'to-delete.txt'))
    // New file with non-English letters
    const unicodeName = 'café-日本語.txt'
    writeFileSync(join(repo, unicodeName), 'unicode content\n', 'utf8')
    // Binary file (contains NUL byte)
    writeFileSync(join(repo, 'image.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]))
    // Large > 2 MB file
    writeFileSync(join(repo, 'huge.txt'), 'a'.repeat(MAX_DIFF_BYTES + 1024), 'utf8')

    const res = await changes(repo)
    expect(res.kind).toBe('ok')
    if (res.kind !== 'ok') return

    const byPath = new Map(res.files.map((f) => [f.path, f]))

    expect(byPath.get('keep me.txt')?.status).toBe('changed')
    expect(byPath.get('renamed file.txt')?.status).toBe('renamed')
    expect(byPath.get('renamed file.txt')?.oldPath).toBe('to-rename.txt')
    expect(byPath.get('to-delete.txt')?.status).toBe('deleted')
    expect(byPath.get(unicodeName)?.status).toBe('new')
    expect(byPath.get('image.bin')?.binary).toBe(true)
    expect(byPath.get('huge.txt')?.size).toBeGreaterThan(MAX_DIFF_BYTES)

    // Diff for edited file with spaces works
    const editedDiff = await fileDiff(repo, 'keep me.txt')
    expect(editedDiff).toContain('-line 2')
    expect(editedDiff).toContain('+line 2 edited')

    // Binary and >2MB return empty diff string (never hang)
    expect(await fileDiff(repo, 'image.bin')).toBe('')
    expect(await fileDiff(repo, 'huge.txt')).toBe('')
  }, 20_000)
})
