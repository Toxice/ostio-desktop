# Actum Desktop

Desktop app for watching coding agent sessions, approving messages, file sends, and connection requests, running agent terminals, and inspecting Git diffs on top of the local `actum` engine.

## Requirements

- Node.js 22+
- Git
- The `actum` CLI installed and available on `PATH`

## Development

```bash
npm install
npm run dev
```

In development mode, open `#gallery` in the window hash to inspect all controls in dark and light themes side by side.

## Verification

```bash
npm run typecheck
npm test
npm run test:e2e
```

## Packaging

```bash
npm run dist
```

Installers are written to `dist/` with Electron security fuses enabled (`RunAsNode`, `NODE_OPTIONS`, and CLI inspect flags disabled; app code loads only from the packaged ASAR archive). Nothing is published automatically.

## Security model

- Renderer windows run with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and a strict Content Security Policy.
- The local hub key (`X-Actum-Hub`) never leaves the Electron main process, and `hub.lock` is checked before every request so a stale `control.json` cannot leak credentials to another local process.
- Message approvals enforce the reading guard (scroll to end plus a 1-second wait, with a second confirmation for loose or unknown permission modes) and send only the exact message IDs shown on screen.
