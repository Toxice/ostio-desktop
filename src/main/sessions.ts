import { stat } from 'node:fs/promises'
import { AGENTS } from '../shared/agents'
import type { LastSession, TerminalInfo } from '../shared/types'

export const MAX_LAST_SESSIONS = 20

/**
 * Saves the sessions of this run whenever they change, for the next start. Until the first one starts, the list of the
 * last time stays. A session that has ended stays in it too: at the end of the app all of them end.
 */
export function rememberSessions(
  save: (sessions: LastSession[]) => void
): (terminals: TerminalInfo[]) => void {
  let last: string | null = null
  return (terminals) => {
    if (last === null && terminals.length === 0) return
    const sessions = terminals.slice(0, MAX_LAST_SESSIONS).map((t) => ({
      name: t.name,
      agentId: AGENTS.find((a) => a.name === t.agent)?.id ?? 'terminal',
      folder: t.folder
    }))
    const now = JSON.stringify(sessions)
    if (now === last) return
    last = now
    save(sessions)
  }
}

export function withFolders(sessions: LastSession[]): Promise<Array<LastSession & { exists: boolean }>> {
  return Promise.all(
    sessions.map(async (s) => ({
      ...s,
      exists: await stat(s.folder).then(
        (found) => found.isDirectory(),
        () => false
      )
    }))
  )
}
