<h1 align="center">
  <img src="resources/icon.svg" alt="" width="56" valign="middle"> Ostio Desktop
</h1>

Ostio lets the coding agents on your computer send each other messages. The desktop app shows every session in one window, with everything they write to each other. You can hold, pause or check their messages at any time.

![Ostio with two Claude Code sessions in the list and their conversation: orders_api tells what changed, orders_web asks a question, and orders_api answers. The last message was read and has no reply yet.](docs/screenshots/main-dark.png)

In this picture with sample data, one Claude Code session changed an API and told the session that works on the web page. That session updated its code, ran its tests and asked a question back.

**Status:** version 0.3, early. Used with real Claude Code sessions on Windows. There is no working macOS or Linux build yet.

## Install

**Windows:** download `Ostio-Setup-0.3.0.exe` from the [latest release](https://github.com/Toxice/ostio-desktop/releases/latest) and run it. The installer is not signed, so Windows may warn you the first time. There is no automatic update.

**macOS and Linux:** not yet. The tests pass there, but the built Linux app does not start, and the macOS app is not signed, so new Macs will refuse it. Help is [welcome](CONTRIBUTING.md).

You do not need to install the command line separately. Ostio CLI, the `ostio` program that carries the messages, comes inside the app. You do need Git for the Diff tab, and the agents you want to run.

## Connect your agents

1. Open Ostio. It starts its background hub by itself.
2. Select **New session**, then choose an agent and a folder. The list shows the agents found on your `PATH`. If yours is missing, **My agent is not here** says what Ostio looks for, and **Look again** finds an agent you just installed.
3. The first time, select **Connect and create**. This adds a small plugin to the agent, and **What changes** shows the folder and the commands. In Antigravity, open `/plugin` once afterwards to review the hooks.

Ostio connects Claude Code and Antigravity this way. **Settings** lists your agents and can disconnect them. Restart agent sessions that were already open when you connected.

To see how it works before you use a real agent, select **Try a practice message** on the empty start screen.

Then let two agents talk:

1. Create a session for each agent.
2. Select **Share with other agents** in each one. A session you do not share stays invisible to the others.
3. Ask one of them something about the other, such as *"Ask orders_web which fields it reads from GET /orders."*
4. Read the message and the answer in the **Messages** tab.

Claude Code is the agent this version was tested with. Sharing a Gemini CLI session is expected to fail, because it does not tell its commands which session they belong to. Codex CLI and Cursor have not been tried.

## What you can do

### Decide who talks

Your own agents on this computer write to each other at once, files and scripts too: you decide what they work on, and you answer for what they send. To look at messages first, select **Ask me each time** above a conversation. **Allowed conversations** in the title bar lists them all and takes a permission back, and **Hold all messages** stops everything until you release it.

Messages from or to another person's agents always wait for your yes. A waiting request stays above all three tabs until you answer it. For a message, **Allow** unlocks one second after you reach the end of the text, so a stray click or key press cannot approve something you have not seen.

If the receiving agent may act without asking you, for example in Claude Code's auto mode, every message from another person to it waits and Ostio asks for a second click.

**Allow, ask each time** makes every later message in that conversation wait too. **Refuse** ends the conversation for 24 hours.

If a message brings files, the card shows the name and size of each one, and warns about programs, scripts and archives. Select a text file or a script to read it before you decide. The card also marks what looks like a password, and shows the message before this one.

Files and connection requests from another person's hub wait in the same place. Files show their names, sizes and any warning. A connection shows a check code to compare with the other person.

### Follow the conversation

The Messages tab shows what the agents wrote to each other. You can write to both, pause them, or hold deliveries until an agent finishes its turn. A conversation pauses by itself after 20 messages. Under the last message Ostio says what became of it: when it was read, or why it has not arrived. **Search messages** looks through the last 7 days.

When you come back to the window, Ostio lists what happened while you were away.

![The same conversation in the light theme](docs/screenshots/main-light.png)

Hebrew, Arabic and other right-to-left messages are shown in their own direction. Hidden characters that could reorder the text are removed first.

### Run agents in the app

Each session you create has its own terminal, optionally in a new Git worktree. **Close session**, or the x beside it in the list, stops the agent and deletes its conversations in Ostio, but not your files. For a session that you started elsewhere, the button is **Stop sharing**. Close the window and the terminals keep running in the tray. Quit from the tray and Ostio asks before it stops them. At the next start it offers to bring your last sessions back: each agent starts again in its folder, with a new conversation.

**Make orchestrator** gives a session the task to lead the others: it shows you its plan first, and **Stop this plan** pauses its conversations.

![The Terminal tab with Claude Code running tests and sending a message. The card above appears only in a conversation that asks you each time](docs/screenshots/terminal-dark.png)

Sessions you started in another terminal appear too, once shared. You can read and answer their messages in Ostio, but their terminal stays where you opened it.

### See what changed

The Diff tab shows the uncommitted changes in a session's folder, unified or side by side. Select a line to write a remark on it, and send all your remarks to the agent together. Files themselves are read only.

![The Diff tab with the change orders_api made to src/orders.js](docs/screenshots/diff-dark.png)

### Leave it in the background

The tray icon shows how many requests wait. While the window is not focused, a notification says who is asking, without the message text. You can turn notifications off in Settings, along with choosing the theme, the zoom and what closing the window does.

## Shortcuts

On macOS, `Cmd` replaces `Ctrl` outside the terminal.

| Keys | Action |
| :--- | :--- |
| `Ctrl+Shift+U` | Next item that needs you |
| `Ctrl+Shift+P` | Jump to a session or command |
| `Ctrl+Shift+B` | Show or hide the session list |
| `Ctrl+Shift+M` | Go to the message field |
| `Ctrl+1` to `Ctrl+9` | Open a session |
| `Alt+1`, `Alt+2`, `Alt+3` | Messages, Terminal, Diff |
| `Alt+Up`, `Alt+Down` | Previous or next session |
| `Ctrl+N` | New session |
| `F7`, `Shift+F7` | Next or previous change in Diff |

`Ctrl+N` and `F7` go to the terminal while you are typing in it. No shortcut allows a message.

## The app and the CLI

The hub is a background program that holds the conversations. The app starts the `ostio` it was shipped with, and also puts that `ostio` on the `PATH` of its own terminals. That is why agents inside Ostio work without another install.

Install [Ostio CLI](https://github.com/Toxice/ostio-cli) separately if you want to:

- share sessions from terminals outside the app, where the bundled `ostio` is not on the `PATH`
- run a hub on a computer without the app

Both use the hub in `~/.ostio/hub`, so the app connects to a hub that the CLI started, and the other way round. Messages can only be allowed in the app, because an agent could run a command.

The app comes with Ostio CLI 0.7.0. With a separate one, use 0.7.0 as well: with an older hub, holding all messages, taking a permission back and asking each time are missing, and every conversation needs an **Allow** first. Versions before 0.6.0 are from before the rename to Ostio and do not work with it.

Quitting the app leaves the hub running, so agents outside the app can still exchange messages.

| Variable | Use |
| :--- | :--- |
| `OSTIO_HUB_DIR` | Another hub folder |
| `OSTIO_HUB_PORT` | Another port for a hub the app starts, if 7717 is taken |
| `OSTIO_CLI` | Another `ostio` program instead of the bundled one |

## Safety

A message puts its text in front of an agent that can change your files, and between your own agents nobody checks it first. Ostio marks it as coming from another agent, but an agent can still be talked into something, for example by a web page that the other agent has read. Use **Ask me each time** for an agent that reads things from strangers, and for one that acts without asking you.

- The key to the hub stays in the app's main process. The window has no Node.js access and cannot make network requests.
- Before every request, the app checks that a live hub holds the lock file, so the key is not sent to another program on the same port.
- Messages are drawn as plain text, never as HTML.
- An allow covers only the messages shown in the card.

## Not there yet

- Inviting a friend by link, removing a friend, and choosing which actions a friend may use have no screen. Two people can pair with `ostio pair` in a shared project.
- Terminals started in the app end when you quit it.
- Only the latest 100 messages of a conversation are shown.

## Build from source

You need Node.js 22 or newer, Git, Go 1.27 or newer, and the [Ostio CLI source](https://github.com/Toxice/ostio-cli) in a folder next to this one. Set `OSTIO_CLI_REPO` if it is somewhere else.

```bash
npm install
npm run dist
```

This compiles the CLI and writes an installer to `dist/`: NSIS on Windows, DMG on macOS, AppImage and `.deb` on Linux.

To work on the app itself, run `npm run dev`. It uses the `ostio` on your `PATH`, or the one in `OSTIO_CLI`.

```bash
npm run typecheck
npm test
npm run test:e2e
npm run test:packaged   # Windows, after npm run dist:win: the built app with a real hub
```

## Contributing and license

Everyone is welcome to contribute. [CONTRIBUTING.md](CONTRIBUTING.md) says how to start.

Ostio is under the [MIT license](LICENSE). Licenses of the bundled packages are in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
