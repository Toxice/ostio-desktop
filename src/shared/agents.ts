export interface AgentDefinition {
  id: string
  name: string
  command: string
}

// Command names taken from the CLI repository/internal/bridge SetupSpec.Program, plus plain terminal.
export const AGENTS: readonly AgentDefinition[] = [
  { id: 'claude', name: 'Claude Code', command: 'claude' },
  { id: 'codex', name: 'Codex CLI', command: 'codex' },
  { id: 'gemini', name: 'Gemini CLI', command: 'gemini' },
  { id: 'antigravity', name: 'Antigravity', command: 'agy' },
  { id: 'cursor', name: 'Cursor', command: 'cursor' },
  { id: 'terminal', name: 'Plain terminal', command: '' }
]

export function findAgentDefinition(id: string): AgentDefinition | undefined {
  return AGENTS.find((a) => a.id === id)
}

export function computeWorktreePath(folder: string, branch: string): string {
  const cleaned = folder.trim().replace(/[\\/]+$/, '')
  const sep = cleaned.includes('\\') && !cleaned.includes('/') ? '\\' : '/'
  const lastSep = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'))
  const parent = lastSep > 0 ? cleaned.slice(0, lastSep) : cleaned
  const base = lastSep >= 0 ? cleaned.slice(lastSep + 1) : cleaned
  const safeBranch = branch
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!cleaned || !safeBranch) return ''
  return `${parent}${sep}${base}-${safeBranch}`
}
