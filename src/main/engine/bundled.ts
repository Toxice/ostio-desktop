import { existsSync } from 'node:fs'
import { delimiter, dirname, isAbsolute, join } from 'node:path'

function bundledCli(resourcesPath: string | undefined): string | null {
  if (!resourcesPath) return null
  const file = join(resourcesPath, 'bin', process.platform === 'win32' ? 'ostio.exe' : 'ostio')
  return existsSync(file) ? file : null
}

export function engineBinary(
  env: NodeJS.ProcessEnv = process.env,
  resourcesPath: string | undefined = process.resourcesPath
): string {
  return env['OSTIO_CLI'] || bundledCli(resourcesPath) || 'ostio'
}

/** Another program may hold the default port 7717. */
export function hubArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const port = env['OSTIO_HUB_PORT']
  return port ? ['hub', '--port', port] : ['hub']
}

/** Agents in the app's own terminals run `ostio` by name, also when only the app is installed. */
export function withBundledCli(
  env: NodeJS.ProcessEnv,
  resourcesPath: string | undefined = process.resourcesPath
): NodeJS.ProcessEnv {
  const cli = engineBinary(env, resourcesPath)
  if (!isAbsolute(cli)) return env // it is on the PATH already
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const bin = dirname(cli)
  return { ...env, [key]: env[key] ? `${bin}${delimiter}${env[key]}` : bin }
}
