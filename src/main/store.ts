import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { takeOverSettings } from './old'
import { MAX_LAST_SESSIONS } from './sessions'
import { findAgentDefinition } from '../shared/agents'
import type { DesktopSettings, LastSession, WindowBounds } from '../shared/types'

export const DEFAULT_SETTINGS: DesktopSettings = {
  theme: 'system',
  notifications: true,
  terminalAlwaysDark: false,
  closeTo: 'tray',
  zoom: 1,
  sidebarWidth: 260,
  sidebarCollapsed: false,
  pins: [],
  readPositions: {}
}

export function defaultSettingsPath(): string {
  const override = process.env['OSTIO_DESKTOP_STATE']
  if (override && override.trim().length > 0) return override
  const path = join(homedir(), '.ostio', 'desktop-state.json')
  takeOverSettings(path)
  return path
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function sanitizeSettings(raw: unknown): DesktopSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS, pins: [], readPositions: {} }
  const r = raw as Record<string, unknown>

  const theme =
    r['theme'] === 'system' || r['theme'] === 'light' || r['theme'] === 'dark'
      ? r['theme']
      : DEFAULT_SETTINGS.theme
  const closeTo = r['closeTo'] === 'tray' || r['closeTo'] === 'quit' ? r['closeTo'] : DEFAULT_SETTINGS.closeTo

  const pins = Array.isArray(r['pins'])
    ? r['pins'].filter((p): p is string => typeof p === 'string' && p.length > 0)
    : []

  const readPositions: Record<string, string> = {}
  if (r['readPositions'] && typeof r['readPositions'] === 'object') {
    for (const [k, v] of Object.entries(r['readPositions'] as Record<string, unknown>)) {
      if (typeof v === 'string') readPositions[k] = v
    }
  }

  let windowBounds: WindowBounds | undefined
  if (r['windowBounds'] && typeof r['windowBounds'] === 'object') {
    const b = r['windowBounds'] as Record<string, unknown>
    const width = clampNumber(b['width'], 900, 10000, 1100)
    const height = clampNumber(b['height'], 600, 10000, 720)
    windowBounds = {
      width,
      height,
      ...(typeof b['x'] === 'number' && Number.isFinite(b['x']) ? { x: b['x'] } : {}),
      ...(typeof b['y'] === 'number' && Number.isFinite(b['y']) ? { y: b['y'] } : {})
    }
  }

  const lastSessions: LastSession[] = []
  for (const entry of Array.isArray(r['lastSessions']) ? (r['lastSessions'] as unknown[]) : []) {
    const { name, agentId, folder } = (entry ?? {}) as Record<string, unknown>
    if (typeof name !== 'string' || !name || typeof folder !== 'string' || !folder) continue
    if (typeof agentId !== 'string' || !findAgentDefinition(agentId)) continue
    lastSessions.push({ name, agentId, folder })
  }

  return {
    theme,
    notifications: typeof r['notifications'] === 'boolean' ? r['notifications'] : DEFAULT_SETTINGS.notifications,
    terminalAlwaysDark:
      typeof r['terminalAlwaysDark'] === 'boolean'
        ? r['terminalAlwaysDark']
        : DEFAULT_SETTINGS.terminalAlwaysDark,
    closeTo,
    zoom: clampNumber(r['zoom'], 0.8, 2, DEFAULT_SETTINGS.zoom),
    sidebarWidth: Math.round(clampNumber(r['sidebarWidth'], 220, 360, DEFAULT_SETTINGS.sidebarWidth)),
    sidebarCollapsed:
      typeof r['sidebarCollapsed'] === 'boolean'
        ? r['sidebarCollapsed']
        : DEFAULT_SETTINGS.sidebarCollapsed,
    pins,
    readPositions,
    ...(windowBounds ? { windowBounds } : {}),
    ...(lastSessions.length > 0
      ? { lastSessions: lastSessions.slice(0, MAX_LAST_SESSIONS) }
      : {})
  }
}

export function loadSettings(filePath = defaultSettingsPath()): DesktopSettings {
  if (!existsSync(filePath)) {
    return { ...DEFAULT_SETTINGS, pins: [], readPositions: {} }
  }
  try {
    const text = readFileSync(filePath, 'utf8')
    const parsed: unknown = JSON.parse(text)
    return sanitizeSettings(parsed)
  } catch {
    try {
      const backup = `${filePath}.damaged-${Date.now()}`
      copyFileSync(filePath, backup)
    } catch {
      // Ignore backup failures on read-only paths
    }
    return { ...DEFAULT_SETTINGS, pins: [], readPositions: {} }
  }
}

export function saveSettings(
  patch: Partial<DesktopSettings>,
  filePath = defaultSettingsPath()
): DesktopSettings {
  const current = loadSettings(filePath)
  const merged = sanitizeSettings({
    ...current,
    ...patch,
    readPositions: patch.readPositions
      ? { ...current.readPositions, ...patch.readPositions }
      : current.readPositions
  })

  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmpPath, JSON.stringify(merged, null, 2) + '\n', 'utf8')
  renameSync(tmpPath, filePath)
  return merged
}

export interface DisplayRect {
  x: number
  y: number
  width: number
  height: number
}

export function clampBoundsToDisplays(
  bounds: WindowBounds,
  displays: DisplayRect[]
): WindowBounds {
  const width = Math.max(900, Math.round(bounds.width))
  const height = Math.max(600, Math.round(bounds.height))
  if (displays.length === 0) {
    return { width, height }
  }

  if (typeof bounds.x === 'number' && typeof bounds.y === 'number') {
    const visibleOnAny = displays.some((d) => {
      const overlapX =
        Math.min(bounds.x! + width, d.x + d.width) - Math.max(bounds.x!, d.x)
      const overlapY =
        Math.min(bounds.y! + height, d.y + d.height) - Math.max(bounds.y!, d.y)
      return overlapX >= 100 && overlapY >= 100
    })
    if (visibleOnAny) {
      return { x: Math.round(bounds.x), y: Math.round(bounds.y), width, height }
    }
  }

  const primary = displays[0]
  const clampedWidth = Math.min(width, Math.max(900, primary.width))
  const clampedHeight = Math.min(height, Math.max(600, primary.height))
  const x = Math.round(primary.x + Math.max(0, (primary.width - clampedWidth) / 2))
  const y = Math.round(primary.y + Math.max(0, (primary.height - clampedHeight) / 2))
  return { x, y, width: clampedWidth, height: clampedHeight }
}
