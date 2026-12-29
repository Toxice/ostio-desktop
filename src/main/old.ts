import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { isLocked } from './engine/lock'

// The name until 0.5.1. The hub moves its own folder; the app copies its settings.
export const OLD_NAME = 'actum'

export function takeOverSettings(filePath: string, home = homedir()): void {
  const old = join(home, `.${OLD_NAME}`, 'desktop-state.json')
  if (existsSync(filePath) || !existsSync(old)) return
  mkdirSync(dirname(filePath), { recursive: true })
  copyFileSync(old, filePath)
}

export function oldHubRuns(hubDir: string, home = homedir()): boolean {
  if (hubDir !== join(home, '.ostio', 'hub') || existsSync(hubDir)) return false
  return isLocked(join(home, `.${OLD_NAME}`, 'hub', 'hub.lock'))
}
