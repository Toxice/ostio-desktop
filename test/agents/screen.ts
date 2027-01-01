// What a real agent shows in its terminal, read as text. No Electron and no agent in here, so it is unit tested.

export interface Question {
  kind: 'trust' | 'command' | 'other'
  /** The command it wants to run; empty when the screen does not show one. */
  command: string
  /** The keys that answer yes. */
  yes: string[]
}

const POINTER = /^[\s│]*[❯>›]\s*/
const OPTION = /^[\s│]*(?:[❯>›]\s*)?(?:\d+[.)]\s*)?(yes|no)\b/i

/** The keys that move from the marked answer to a plain "Yes", and select it. */
function keysToYes(lines: string[]): string[] | null {
  const options = lines.filter((l) => OPTION.test(l))
  const marked = options.findIndex((l) => POINTER.test(l))
  // The plain yes: not "Yes, and do not ask again", which would change the agent's settings.
  const yes = options.findIndex(
    (l) => /\byes\b/i.test(l) && !/(don.t|do not) ask|always|allow all|auto mode|for this (session|project|conversation)/i.test(l)
  )
  if (marked < 0 || yes < 0) return null
  const step = yes > marked ? 'ArrowDown' : 'ArrowUp'
  return [...Array<string>(Math.abs(yes - marked)).fill(step), 'Enter']
}

/** The question that the agent asks right now, or null. */
export function question(screen: string): Question | null {
  const lines = screen.split('\n').map((l) => l.trimEnd())
  const last = lines.findLastIndex((l) => OPTION.test(l))
  if (last < 0) return null
  // A question stands at the end of the screen; older ones have scrolled up.
  if (lines.slice(last + 1).filter((l) => l.trim()).length > 6) return null
  const near = lines.slice(Math.max(0, last - 24), last + 1)
  const yes = keysToYes(near)
  if (!yes) return null
  const text = near.join('\n')
  if (/trust (the contents of )?this (folder|project|repository)/i.test(text)) return { kind: 'trust', command: '', yes }
  const command = findCommand(near)
  return { kind: command ? 'command' : 'other', command, yes }
}

/** All rows of the command: a yes to its first row would be a yes to the rest too. */
function findCommand(lines: string[]): string {
  const ask = lines.findLastIndex((l) => /^\s*(Do you want to proceed|Run this command)\?\s*$/.test(l))
  if (ask < 0) return ''
  const before = lines.slice(0, ask)
  const isRuler = (l: string) => /^\s*╌{10,}\s*$/.test(l)
  const bottom = before.findLastIndex(isRuler) // Claude Code draws a dashed line above and below it
  const top = bottom < 0 ? before.findLastIndex((l) => /requesting permission for:/i.test(l)) : before.slice(0, bottom).findLastIndex(isRuler)
  if (top < 0) return ''
  const rows = before.slice(top + 1, bottom < 0 ? undefined : bottom).filter((l) => l.trim())
  // In a frame a row that goes on is indented; any other row is a line of its own, which mayRun() refuses
  const ownLine = (l: string) => /^\s*│ \S/.test(l)
  return rows
    .map((l, i) => (i === 0 ? '' : ownLine(l) ? '\n' : ' ') + l.replace(/^\s*│/, '').trim())
    .join('')
}

/** Commands that a test may say yes to: the ones by which sessions talk, one at a time. */
export function mayRun(command: string): boolean {
  if (!/^"?ostio(\.exe)?"?\s+(share|unshare|people|talks|send|read)\b/.test(command)) return false
  // Quoted text may hold anything that the shell does not run; outside it nothing may be chained or redirected.
  const outside = command.replace(/'[^']*'/g, "''").replace(/"(?:[^"\\$`]|\\.)*"/g, '""')
  return !/[;&|<>`$()\n…]/.test(outside)
}
