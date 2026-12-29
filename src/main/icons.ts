import { join } from 'node:path'

export function appIconPath(resourcesDir: string, platform: NodeJS.Platform): string {
  return join(resourcesDir, platform === 'win32' ? 'icon.ico' : 'icon.png')
}
