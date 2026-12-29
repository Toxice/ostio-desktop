import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses'
import { join } from 'node:path'

function resolveExecutable(context) {
  const { appOutDir, electronPlatformName, packager } = context
  const productName = packager.appInfo.productFilename
  if (electronPlatformName === 'darwin') {
    return join(appOutDir, `${productName}.app`)
  }
  if (electronPlatformName === 'win32') {
    return join(appOutDir, `${productName}.exe`)
  }
  return join(appOutDir, packager.executableName || productName.toLowerCase())
}

export default async function applyFuses(context) {
  const executablePath = resolveExecutable(context)
  await flipFuses(executablePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true
  })
}
