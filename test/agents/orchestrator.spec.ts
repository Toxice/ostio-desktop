import { test, expect } from '@playwright/test'
import { isInstalled, startApp } from './driver'

test.skip(!isInstalled('claude'), 'needs Claude Code on this computer')

test('the flag makes Claude Code an orchestrator that answers a task with a plan', async ({}, info) => {
  const app = await startApp()
  try {
    const lead = await app.agent('claude', 'lead')
    await lead.ask('Run exactly this command and nothing else: ostio share lead')
    await app.page.getByRole('button', { name: 'Make orchestrator' }).click({ timeout: 20_000 })
    await expect(app.page.getByText('This is the orchestrator.')).toBeVisible()
    expect(await lead.settle()).not.toMatch(/unknown (command|skill)/i)
    await lead.say(
      'Task: two sessions, api and web, should each add a page counter. Send nothing yet and run no command. Answer only with PLAN: and one short line for each session.'
    )
    await lead.until('a plan with both sessions', async () =>
      /PLAN:[\s\S]*api[\s\S]*web/.test((await lead.screen()).split('one short line for each session.').at(-1) ?? '')
    )
  } finally {
    await app.page.screenshot({ path: info.outputPath('end.png') }).catch(() => {})
    await app.close()
  }
})
