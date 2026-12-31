import { test, expect } from '@playwright/test'
import { allowIfAsked, allowMessage, isInstalled, messagesOf, startApp, type AgentId } from './driver'

const only = (process.env['OSTIO_TEST_AGENTS'] ?? 'claude,antigravity').split(',') as AgentId[]
const found = only.filter(isInstalled)
const run = (command: string) => `Run exactly this command and nothing else: ${command}`

// Both ways, because the two agents hear about a message differently: Claude Code wakes up, Antigravity is told to look.
const pairs: [AgentId, AgentId][] =
  found.length > 1 ? [[found[0], found[1]], [found[1], found[0]]] : found.length === 1 ? [[found[0], found[0]]] : []

test.skip(pairs.length === 0, 'needs Claude Code or Antigravity on this computer')

for (const [first, second] of pairs) {
  test(`${first} asks ${second}, the user allows it, and the answer comes back`, async ({}, info) => {
    const app = await startApp()
    try {
      const asker = await app.agent(first, 'alpha')
      const answerer = await app.agent(second, 'bravo')
      await asker.ask(run('ostio share alpha'))
      expect(asker.approved).toEqual(['ostio share alpha'])
      // Without the second sentence Claude Code reads the question and asks its user before it answers, as it should
      await answerer.ask(
        'Run this command: ostio share bravo. Later, when another session asks you something through Ostio, answer it with ostio send.'
      )
      expect(answerer.approved).toEqual(['ostio share bravo'])

      await asker.ask(run('ostio send bravo "What is 20 + 22? Send alpha only the number."'))
      const shown = await allowMessage(app.page, 'alpha', 'bravo')
      expect(shown).toBe('What is 20 + 22? Send alpha only the number.')

      if (second === 'antigravity') await answerer.say('Read your Ostio message and answer it.')
      const answers = async () => (await messagesOf(app.page, 'alpha')).filter((m) => m.from === 'bravo')
      await answerer.until('bravo answers', async () => {
        await allowIfAsked(app.page, 'bravo', 'alpha')
        return (await answers()).length > 0
      })
      expect((await answers())[0].text).toContain('42')

      if (first === 'antigravity') await asker.say('Read your Ostio message and tell me the number.')
      // Claude Code wakes up and runs `ostio read`; Antigravity gets the message together with what its user types
      await asker.until('alpha knows the answer', async () => (await asker.screen()).includes('42'))
    } finally {
      await app.page.screenshot({ path: info.outputPath('end.png') }).catch(() => {})
      await app.close()
    }
  })
}
