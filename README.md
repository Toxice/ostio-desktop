# Actum Desktop

Actum Desktop is a desktop companion for the [`actum`](https://github.com/Toxice/actum) Go CLI. It lets you watch coding agent sessions, review and approve held messages, file sends, and connection requests, run built-in agent terminals, and inspect Git diffs.

You can use the `actum` CLI alone, Actum Desktop alone, or both side by side. Both talk to the same local hub in `~/.actum/hub` (or `ACTUM_HUB_DIR`).

## Installation

Actum Desktop requires Git and the `actum` CLI installed on your `PATH`.

v0.1 releases on [GitHub Releases](https://github.com/Toxice/actum-desktop/releases) ship as unsigned manual installers:

- Windows: NSIS installer
- macOS: DMG for Intel and Apple Silicon
- Linux: AppImage and `.deb`

No auto-updater is included yet.

## Session list and window

A 40px custom title bar holds the sidebar toggle, a one-color Actum mark, a clickable `N need you` badge (hidden when 0), the active session name and folder, and the Settings button.

The sidebar groups sessions into three sections:

- `Needs you` appears only when items wait (held messages, pending file sends, or connection requests), ordered oldest first.
- `This computer` keeps pinned rows at the top and unpinned rows in fixed creation order. Status changes never reorder rows.
- `Friends` lists shared remote sessions.

Each row pairs a status shape with text: a green dot for `Working`, a gray ring for `Idle N min`, a gray dash for `Away`, and a red square for `Stopped with exit code N` or `Stopped with an error`. Sky blue is reserved strictly for items in `Needs you`.

The sidebar resizes from 220px to 360px by mouse or arrow keys, collapses via the title bar button or `Ctrl+Shift+B`, and auto-collapses on narrow viewports. The app remembers window bounds clamped onto connected monitors (minimum 900x600), hides shortcut hints below 1100px, and supports native right-click context menus with every action also reachable from Jump.

## Approval card and reading guard

When a session has a waiting request, the approval card stays visible above the tab body across Messages, Terminal, and Diff. Pressing `Ctrl+Shift+U` or clicking a waiting item focuses the card heading, never an Allow button.

Message approvals require scrolling to the end of the held text and waiting 1 second before Allow enables. Held keys (`repeat`) and key presses less than 150ms apart restart the timer, and new arriving messages restart the guard and require scrolling again. Risky local sessions (`asks` or `blind`) require a two-step confirmation with a fresh 1-second wait.

Available message actions are `Allow`, `Allow, ask each time` / `Allow, stop asking` (both send the exact `seen` message IDs), and `Refuse` with a 24-hour confirmation step. A single-flight lock stops duplicate requests on double-click and keeps buttons disabled until fresh state arrives.

Actum Desktop checks held text against 8 right-to-left scripts (Hebrew, Arabic, Syriac, Thaana, Nko, Mandaic, Samaritan, and Adlam). Non-English text is replaced with a notice pointing to the web UI, Allow is disabled, and Refuse stays enabled.

File-send approvals list each file name, size, and warning above the buttons. Actions are `Send directly` (disabled when `can_native` is false), saved storage profiles (`github` or `s3`), and `Cancel`.

Connection-request approvals show the requester address, a monospace check code, an unticked session-sharing checklist, an optional `Also connect back` checkbox when `back_invite` is true, and Allow or Refuse buttons.

## Messages, unread tracking, and composer

Messages render as plain React text nodes (never raw HTML) with `HH:MM` timestamps, a person indicator, attachment chips, and a `Showing the latest 100 messages` banner when history is capped.

The conversation bar switches between talks when a session has several, toggles `Deliver: during work` and `Deliver: after the turn` when the engine supports it, and provides `Pause` and `Continue`.

The composer grows from 1 to 5 lines as you type (`Enter` sends, `Shift+Enter` adds a newline). Per-session drafts survive disconnects and session switches. External sessions without talks replace Send with `Copy`.

Unread counts clear only when the window is focused, the talk is open, and the list is scrolled to the bottom. Read positions persist in `~/.actum/desktop-state.json`.

## Built-in terminals and new sessions

The `New session` dialog (`Ctrl+N`) lists only coding agents found on `PATH` (Claude Code, Codex CLI, Gemini CLI, Antigravity, Cursor) plus `Plain terminal`. You pick a folder and can optionally run `git worktree add <path> -b <branch>`, with the target path shown before creation.

Built-in terminals run on `node-pty` with stripped agent environment variables, a 512 KB rolling buffer, Windows process-tree cleanup on stop, unambiguous session linking, and a click-gated `Share with other agents` button.

Terminal views use `@xterm/xterm` 6 with the WebGL renderer (automatic fallback when WebGL is unavailable), 5,000-line scrollback, 1-write-per-frame batching outside React state, and `Ctrl`-click (`Cmd`-click on macOS) to open `http` and `https` links. External sessions show `Open terminal in folder`.

## Git diff viewer

The Diff tab offers read-only Unified and Side-by-side views next to a file list with status indicators (`A`, `N`, `D`, `R`, `M`). Diffs are parsed with `@pierre/diffs` and virtualized with `@tanstack/react-virtual` so 20,000-line diffs scroll smoothly, with word-level change highlights.

Press `F7` or `Shift+F7` to jump between change blocks. Clicking any diff line inserts `<path>:<line> <code>` into the composer.

The diff loader displays a `Shared by ...` banner when multiple sessions share a folder, guards files over 2 MB and binary files by showing name and size only, and supports unborn repositories plus Unicode and spaced filenames. Git runs behind a known-folder IPC guard with `core.fsmonitor=false`, `--no-ext-diff`, `--no-textconv`, and a 10-second timeout. Diffs refresh automatically when you open the tab or focus the window.

## Jump palette and keyboard shortcuts

Press `Ctrl+Shift+P` (`Cmd+Shift+P` on macOS outside the terminal) to open the Jump palette and search sessions or commands. Actum Desktop has no single-letter shortcuts.

On macOS, `Cmd` replaces `Ctrl` outside the terminal. Inside a focused terminal, those always-active shortcuts use `Ctrl`.

| Windows / Linux | macOS | While terminal has focus | Action |
| :--- | :--- | :--- | :--- |
| `Ctrl+Shift+U` | `Cmd+Shift+U` (`Ctrl+Shift+U` in terminal) | Works | Focus next waiting approval card heading |
| `Ctrl+Shift+P` | `Cmd+Shift+P` (`Ctrl+Shift+P` in terminal) | Works | Open Jump palette |
| `Ctrl+Shift+B` | `Cmd+Shift+B` (`Ctrl+Shift+B` in terminal) | Works | Toggle sidebar |
| `Ctrl+Shift+M` | `Cmd+Shift+M` (`Ctrl+Shift+M` in terminal) | Works | Focus composer |
| `Ctrl+1`..`9` | `Cmd+1`..`9` (`Ctrl+1`..`9` in terminal) | Works | Select session 1 through 9 |
| `Alt+1`..`3` | `Option+1`..`3` | Works | Switch tab (Messages, Terminal, Diff) |
| `Alt+Up` / `Alt+Down` | `Option+Up` / `Option+Down` | Works | Previous or next session |
| `Ctrl+N` | `Cmd+N` | Goes to terminal | Open New session dialog |
| `F7` / `Shift+F7` | `F7` / `Shift+F7` | Goes to terminal | Next or previous change block in Diff |
| `Escape` | `Escape` | Goes to terminal | Close active dialog or menu |

## System tray, notifications, and settings

The system tray icon displays the waiting count in its tooltip and menu (`Show Actum`, `Quit Actum`).

Desktop notifications fire only for new waiting items while the window is blurred. They name who is asking without showing message content or an Allow button, and clicking a notification opens that item.

Closing the window while built-in terminals are running hides it to the tray, or prompts before quitting if the tray is unavailable on Linux or you chose to quit. Quitting Actum Desktop never stops the local `actum` engine.

Settings are stored in `~/.actum/desktop-state.json`, with automatic backup if the file is damaged:

- Theme: `System`, `Light`, or `Dark`, synced live to the UI, title bar buttons, and terminal
- Notifications toggle
- `Keep terminal dark in light theme`
- Close behavior
- Zoom from `80%` to `200%`

## Engine discovery and security model

Actum Desktop resolves `ACTUM_HUB_DIR` or `~/.actum/hub` and verifies that `hub.lock` is actively locked via native OS calls (`koffi` Win32 `LockFileEx` on Windows, `flock` on macOS and Linux) before reading `control.json`. It re-checks the lock before every HTTP request so a stale file cannot leak `X-Actum-Hub` to another process on the same port.

If no hub is running, the app auto-starts `actum hub --no-browser` detached with 13 agent session environment variables stripped. It polls `GET /api/state` every 500ms while focused or waiting, and every 2500ms when blurred and clear, with structural diffing so unchanged state slices keep identity. It also checks `actum version` and hides file approvals and delivery-timing controls on engine 0.5.1 and older (they are enabled on newer releases and `dev` builds).

Process and IPC isolation:

- Renderer windows run with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, a strict production Content Security Policy (`default-src 'none'`, `connect-src 'none'`), and blocked popups and external navigation.
- `X-Actum-Hub` never leaves the Electron main process.
- Named IPC methods validate IDs, types, URL protocols (`http:` and `https:` only), and known session folders in the main process.
- Packaged apps enable Electron security fuses: `RunAsNode: false`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `OnlyLoadAppFromAsar: true`, `EnableEmbeddedAsarIntegrityValidation: true`, and `EnableCookieEncryption: true`.

## Accessibility

Actum Desktop is verified against WCAG 2.2 AA with `@axe-core/playwright` (0 violations across dark and light themes). It uses polite `aria-live` announcements without moving focus, respects `prefers-reduced-motion`, and checks design token contrast in automated tests.

## Development and packaging

Building from source requires Node.js 22+, Git, and the `actum` CLI on `PATH`.

```bash
npm install
npm run dev
```

In development mode, open `#gallery` in the window hash to inspect UI controls in dark and light themes.

Verification:

```bash
npm run typecheck
npm test
npm run test:e2e
```

Packaging installers (written to `dist/`):

```bash
npm run dist
npm run dist:win
```

## Third-party licenses

See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for the licenses of bundled runtime packages.
