// node-pty 1.1.0 ships its macOS helper without permission to run, so no terminal could start.
import { chmodSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

if (process.platform === 'darwin') {
  for (const arch of ['x64', 'arm64']) {
    const helper = `../node_modules/node-pty/prebuilds/darwin-${arch}/spawn-helper`
    chmodSync(fileURLToPath(new URL(helper, import.meta.url)), 0o755)
  }
}
