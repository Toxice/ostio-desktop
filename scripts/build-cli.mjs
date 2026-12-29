// Compiles Ostio CLI into bin/<os>-<arch>, which electron-builder puts beside the app.
// The CLI repository is OSTIO_CLI_REPO, or a folder next to this one that holds cmd/ostio.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const isCli = (dir) => existsSync(join(dir, 'cmd', 'ostio', 'main.go'))
const repo =
  process.env.OSTIO_CLI_REPO ??
  readdirSync(resolve(root, '..'))
    .map((name) => resolve(root, '..', name))
    .find(isCli)
if (!repo || !isCli(repo)) {
  console.error('Ostio CLI source not found. Set OSTIO_CLI_REPO to its folder.')
  process.exit(1)
}

const targets = {
  win32: [['win', 'windows', 'x64']],
  darwin: [
    ['mac', 'darwin', 'x64'],
    ['mac', 'darwin', 'arm64']
  ],
  linux: [['linux', 'linux', 'x64']]
}[process.platform]

for (const [os, goos, arch] of targets) {
  const out = join(root, 'bin', `${os}-${arch}`)
  mkdirSync(out, { recursive: true })
  const file = join(out, goos === 'windows' ? 'ostio.exe' : 'ostio')
  execFileSync('go', ['build', '-trimpath', '-ldflags=-s -w', '-o', file, './cmd/ostio'], {
    cwd: repo,
    stdio: 'inherit',
    env: { ...process.env, CGO_ENABLED: '0', GOOS: goos, GOARCH: arch === 'x64' ? 'amd64' : arch }
  })
  for (const name of ['LICENSE', 'THIRD_PARTY_LICENSES.md']) {
    copyFileSync(join(repo, name), join(out, name))
  }
  console.log(`built ${file}`)
}
