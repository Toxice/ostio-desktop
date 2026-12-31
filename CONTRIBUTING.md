# Contributing to Ostio

Everyone is welcome to contribute: code, bug reports, documentation, or a try on a system we have not tested. macOS and Linux need testing most.

## Before you start

- **Small fix?** Open a pull request.
- **New feature or a change in how something works?** Open an issue first, so you don't spend time on something that will not be merged.
- **The `ostio` command or the hub?** That code is in [ostio-cli](https://github.com/Toxice/ostio-cli).

## Set up

You need Node.js 22 or newer and Git. Fork the repository, then:

```bash
git clone https://github.com/<your name>/ostio-desktop.git
cd ostio-desktop
npm install
npm run dev
```

The app needs Ostio CLI to run with real sessions. [Build from source](README.md#build-from-source) says how to get it. The tests below do not need it.

## Check your change

```bash
npm run typecheck
npm test
npm run test:e2e
```

Add a test for what you fix or add. The same checks run on Windows, macOS and Linux for every pull request.

### With real agents

These tests start Claude Code and Antigravity in the app, let one write to the other, and press Allow. They run only on your computer, never in the pull request checks, and **use your own accounts and usage**.

```bash
npm run build:cli
npm run test:agents
```

- You need the source of [ostio-cli](https://github.com/Toxice/ostio-cli) in a folder next to this one, and at least one of the two agents, signed in. Antigravity also needs its Ostio plugin.
- `OSTIO_TEST_AGENTS=claude` uses only that agent. `OSTIO_TEST_CLAUDE_MODEL` picks another model than Haiku.
- The tests have a hub of their own and say yes only to `ostio` commands such as `share`, `send` and `read`. Any other question from an agent stops the test and shows its screen.

## A few rules

- **Only the user allows a message.** No setting, shortcut or command may do it for them.
- **The key to the hub stays in the main process.** Never send it to the window.
- **Text from agents is shown as plain text.** No `dangerouslySetInnerHTML`.
- **Colors** come from `tokens.css` and `terminal-theme.ts`. Sky blue means "needs you" and nothing else.
- **New packages:** ask in an issue first.

## Send it

Keep a pull request to one subject. Say what changes for the user and how you checked it, with a screenshot if it is visible.

Your contribution is published under the [MIT license](LICENSE), like the rest of the project.
