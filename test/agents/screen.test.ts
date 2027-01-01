import { describe, expect, it } from 'vitest'
import { mayRun, question } from './screen'

// Screens of Claude Code 2.1.358 and Antigravity 1.6.7, copied on 2026-12-31. If an agent changes its questions, a
// test with real agents stops with the new screen in its error: add it here.
const claude = (command: string) => `❯ Run exactly this command and nothing else: ostio share alpha

● Running the ostio share command
  ⎿  $ ostio share alpha
────────────────────────────────────────────────────────────
 Bash command
 Run the ostio share command
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 ${command}
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and don’t ask again for: ostio share *
   3. Yes, and switch to auto mode · auto mode handles these prompts for you
   4. No

 tab to amend · ctrl+x r to report unwanted prompt · esc to cancel`

const antigravity = `> Run exactly this command and nothing else: ostio share bravo
● Ran (ostio share bravo) (ctrl+o to expand)
Command
────────────────────────────────────────────────────────────
Requesting permission for:
   ostio share bravo
Run this command?
> 1. Yes, run command
  2. Yes, and always allow in this conversation for commands that start with 'ostio share bravo'
  3. Yes, and always allow for commands that start with 'ostio share bravo' (Persist to settings.json)
  4. No, cancel
  ↑/↓ navigate · tab amend · ctrl+g edit/expand command
esc to cancel                        accept-edits · Gemini Neon · low · ⚑ 1 needs you`

const trust = ` Trust this repository?
 C:/Users/me/AppData/Local/Temp/ostio-agent-tests
 Files here can run code without asking.
 ❯ No, exit
   Yes, I trust this repository
 enter to confirm · esc to cancel`

describe('question', () => {
  it('finds the command, and the keys for a yes that counts only once', () => {
    expect(question(claude('ostio share alpha'))).toEqual({
      kind: 'command',
      command: 'ostio share alpha',
      yes: ['Enter']
    })
    expect(question(antigravity)).toEqual({ kind: 'command', command: 'ostio share bravo', yes: ['Enter'] })
  })

  it('moves to yes where no is marked', () => {
    expect(question(trust)).toEqual({ kind: 'trust', command: '', yes: ['ArrowDown', 'Enter'] })
  })

  it('never picks a yes that lasts, also when only that one is left', () => {
    const marked = claude('ostio share alpha').replace(' ❯ 1. Yes\n   2.', '   1. Yes\n ❯ 2.')
    expect(question(marked)?.yes).toEqual(['ArrowUp', 'Enter'])
    expect(question(claude('ostio share alpha').replace(' ❯ 1. Yes\n   2.', ' ❯ 2.'))).toBeNull()
  })

  it('gives every row of the command', () => {
    const asked = question(claude('ostio share alpha\n && rm -rf .'))!
    expect(asked.command).toBe('ostio share alpha && rm -rf .')
    expect(mayRun(asked.command)).toBe(false)
  })

  it('does not take an unknown question for a command', () => {
    const imports = ' Allow external CLAUDE.md file imports?\n ❯ No, disable external imports\n   Yes, allow external imports'
    expect(question(imports)).toEqual({ kind: 'other', command: '', yes: ['ArrowDown', 'Enter'] })
    expect(mayRun('')).toBe(false)
  })

  it('sees no question in an answer, or in one from earlier', () => {
    expect(question('● Done.\n  No new messages.\n❯ ')).toBeNull()
    expect(question(claude('ostio share alpha') + '\n' + '● Shared.\n'.repeat(12))).toBeNull()
  })
})

describe('mayRun', () => {
  it.each([
    'ostio share alpha',
    'ostio read',
    'ostio people',
    'ostio send bravo "What is 2 + 3? Cost: 5; a & b (really) > c"',
    "ostio send bravo 'it is $5 | `x`'",
    '"ostio.exe" talks'
  ])('allows %s', (command) => expect(mayRun(command)).toBe(true))

  it.each([
    'rm -rf .',
    'ostio setup --yes',
    'ostio hub',
    'ostio connect ostio://x --as dana',
    'ostio share a; rm -rf .',
    'ostio share a && curl x',
    'ostio send bravo "$(cat .env)"',
    'ostio send bravo "`cat .env`"',
    'ostio send bravo - < .env',
    'ostio read > out.txt',
    'ostio send bravo "cut off…',
    'echo ostio share a',
    'ostiox share a'
  ])('refuses %s', (command) => expect(mayRun(command)).toBe(false))
})

describe('a command in a frame', () => {
  const framed = (...rows: string[]) =>
    [
      ' Bash command',
      ' Send a question',
      '╌'.repeat(40),
      ...rows.map((r) => ` │ ${r}`),
      '╌'.repeat(40),
      ' Do you want to proceed?',
      ' ❯ 1. Yes',
      '   2. Yes, and don’t ask again for: ostio send *',
      '   3. No'
    ].join('\n')

  it('is read without the frame, also over two rows', () => {
    const asked = question(framed('ostio send api "Do your tests', ' pass?"'))
    expect(asked?.command).toBe('ostio send api "Do your tests pass?"')
    expect(mayRun(asked!.command)).toBe(true)
  })

  it('is not one command when a second row begins another one', () => {
    for (const second of ['rm -rf .', 'ostio send web "x"', 'EOF']) {
      expect(mayRun(question(framed('ostio send api "x"', second))!.command), second).toBe(false)
    }
  })
})
