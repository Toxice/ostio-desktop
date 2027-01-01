import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clampBoundsToDisplays, DEFAULT_SETTINGS, loadSettings, saveSettings } from './store'

const tempDirs: string[] = []

function makeFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ostio-store-'))
  tempDirs.push(dir)
  return join(dir, 'desktop-state.json')
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('settings store', () => {
  it('returns defaults when missing and persists patched settings', () => {
    const file = makeFile()
    expect(loadSettings(file)).toEqual(DEFAULT_SETTINGS)

    const saved = saveSettings({ sidebarWidth: 300, sidebarCollapsed: true, pins: ['claude:1'] }, file)
    expect(saved.sidebarWidth).toBe(300)
    expect(saved.sidebarCollapsed).toBe(true)
    expect(saved.pins).toEqual(['claude:1'])

    const reloaded = loadSettings(file)
    expect(reloaded.sidebarWidth).toBe(300)
    expect(reloaded.pins).toEqual(['claude:1'])
  })

  it('backs up damaged JSON and falls back to defaults', () => {
    const file = makeFile()
    writeFileSync(file, '{broken json', 'utf8')

    const loaded = loadSettings(file)
    expect(loaded).toEqual(DEFAULT_SETTINGS)

    const dir = join(file, '..')
    const backups = readdirSync(dir).filter((name) => name.includes('damaged'))
    expect(backups.length).toBeGreaterThanOrEqual(1)
    expect(existsSync(join(dir, backups[0]))).toBe(true)
  })

  it('keeps the last sessions, and skips entries that are damaged', () => {
    const file = makeFile()
    const good = { name: 'api', agentId: 'claude', folder: 'C:\\code\\api' }
    const bad = [null, 'x', { ...good, name: '' }, { ...good, agentId: 'nobody' }, { name: 'a', agentId: 'claude' }]
    writeFileSync(file, JSON.stringify({ zoom: 1.5, lastSessions: [...bad, { ...good, extra: 1 }] }), 'utf8')
    expect(loadSettings(file)).toMatchObject({ zoom: 1.5, lastSessions: [good] })
    expect(saveSettings({ zoom: 1 }, file).lastSessions).toEqual([good])
    expect(saveSettings({ lastSessions: [] }, file).lastSessions).toBeUndefined()
    writeFileSync(file, JSON.stringify({ lastSessions: 'no' }), 'utf8')
    expect(loadSettings(file)).toEqual(DEFAULT_SETTINGS)
  })

  it('moves off-screen window bounds back onto a visible display', () => {
    const displays = [{ x: 0, y: 0, width: 1920, height: 1080 }]
    const offscreen = clampBoundsToDisplays({ x: 3000, y: 2000, width: 1100, height: 720 }, displays)
    expect(offscreen.x).toBeGreaterThanOrEqual(0)
    expect(offscreen.y).toBeGreaterThanOrEqual(0)
    expect((offscreen.x ?? 0) + offscreen.width).toBeLessThanOrEqual(1920)
    expect((offscreen.y ?? 0) + offscreen.height).toBeLessThanOrEqual(1080)

    const onScreen = clampBoundsToDisplays({ x: 100, y: 80, width: 1000, height: 700 }, displays)
    expect(onScreen).toEqual({ x: 100, y: 80, width: 1000, height: 700 })
  })
})
