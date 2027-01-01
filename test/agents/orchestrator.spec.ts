import { test, expect } from '@playwright/test'
import type { Bridge, Talk } from '../../src/shared/types'
import { allowIfAsked, allowMessage, isInstalled, startApp, type TestApp } from './driver'

test.skip(!isInstalled('claude'), 'needs Claude Code on this computer')

/** What the hub knows, also about messages that wait for the user. */
const talks = (page: TestApp['page']) =>
  page.evaluate(
    () =>
      new Promise<Talk[]>((done) => {
        const bridge = (window as unknown as { ostio: Bridge }).ostio
        const off = bridge.onState((state) => {
          done(state.talks)
          setTimeout(() => off())
        })
      })
  )
const sent = async (app: TestApp) =>
  (await talks(app.page)).flatMap((t) => t.messages.filter((m) => m.from === 'lead').map(() => (t.a === 'lead' ? t.b : t.a)))

// A skill is a rule and not a lock, so this may fail now and then.
test('the orchestrator sends nothing before the yes, and its report names its sources', async ({}, info) => {
  test.setTimeout(420_000)
  const app = await startApp()
  try {
    const lead = await app.agent('claude', 'lead')
    const api = await app.agent('claude', 'api')
    const web = await app.agent('claude', 'web')
    for (const agent of [lead, api, web]) {
      await agent.ask(
        `Run this command: ostio share ${agent.name}. Later, when another session asks you something through Ostio, answer it with ostio send.`
      )
    }
    await lead.open()
    await app.page.getByRole('button', { name: 'Make orchestrator' }).click({ timeout: 20_000 })
    await expect(app.page.getByText('This is the orchestrator.')).toBeVisible()
    await lead.settle() // fails when it starts to work without a task

    await lead.ask(
      'Task: I want to know from api and from web, in one sentence each, whether their tests pass. They know it without running anything, and you need to read no files for it.'
    )
    console.log('--- plan\n' + (await lead.screen()))
    expect(await sent(app), 'sent before the yes').toEqual([])

    // Not a bare "yes": the driver would take that row for an answer to choose. And it allows only single, plain commands.
    await lead.say('The plan is good: yes, send it. Use one separate command for each: ostio send NAME "one line of text"')
    await lead.until('a message to both sessions', async () => new Set(await sent(app)).size === 2)

    // web never gets its message, so its answer is missing
    await allowMessage(app.page, 'lead', 'api')
    await api.until('api answers', async () => {
      await allowIfAsked(app.page, 'api', 'lead')
      return (await talks(app.page)).some((t) => t.messages.some((m) => m.from === 'api' && m.state !== 'held'))
    })
    await lead.settle()
    const report = await lead.ask('Report to me now, in at most 12 short lines. Do not wait for web.')
    console.log('--- report\n' + report)
    expect(report).toMatch(/\bapi\b[\s\S]*\d{1,2}:\d{2}|\d{1,2}:\d{2}[\s\S]*\bapi\b/)
    expect(report).toMatch(/\bweb\b/)
    expect(report).toMatch(/not (independently )?(check|verif|confirm)|n't (check|verif|confirm)|unverified|unchecked/i)
  } finally {
    await app.page.screenshot({ path: info.outputPath('end.png') }).catch(() => {})
    await app.close()
  }
})
