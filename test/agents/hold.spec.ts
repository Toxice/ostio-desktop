import { test, expect } from '@playwright/test'
import type { Bridge, Talk } from '../../src/shared/types'
import { allowIfAsked, allowMessage, isInstalled, startApp, type TestApp } from './driver'

test.skip(!isInstalled('claude'), 'needs Claude Code on this computer')

/** State of each message that alpha sent, as the hub says it. */
const sent = (page: TestApp['page']) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const bridge = (window as unknown as { ostio: Bridge }).ostio
        const off = bridge.onState((state: { talks: Talk[] }) => {
          done(state.talks.flatMap((t) => t.messages.filter((m) => m.from === 'alpha').map((m) => m.state)))
          setTimeout(() => off())
        })
      })
  )

test('a message that is sent during a hold arrives only after the release', async ({}, info) => {
  test.setTimeout(300_000)
  const app = await startApp()
  const { page } = app
  try {
    const alpha = await app.agent('claude', 'alpha')
    const bravo = await app.agent('claude', 'bravo')
    await alpha.ask('Run exactly this command and nothing else: ostio share alpha')
    await bravo.ask(
      'Run this command: ostio share bravo. Later, when another session asks you something through Ostio, answer it with ostio send.'
    )
    await alpha.ask('Run exactly this command and nothing else: ostio send bravo "Hello. No answer is needed."')
    await allowMessage(page, 'alpha', 'bravo')
    await bravo.until('bravo reads the first message', async () => (await sent(page)).join() === 'read')
    await bravo.settle()

    await page.getByRole('button', { name: 'Hold all messages' }).click()
    await expect(page.getByText('Messages on hold')).toBeVisible()
    await alpha.ask('Run exactly this command and nothing else: ostio send bravo "What is 20 + 22? Send alpha only the number."')
    await expect.poll(async () => (await sent(page)).join(), { timeout: 20_000 }).toBe('read,waiting')
    await page.waitForTimeout(10_000) // an agent that waits hears about a message in under a second
    expect(await bravo.screen()).not.toContain('20 + 22')
    expect(await sent(page)).toEqual(['read', 'waiting'])

    await page.getByRole('button', { name: 'Release' }).click()
    await expect(page.getByText('Messages on hold')).toBeHidden()
    await bravo.until('bravo reads it', async () => {
      await allowIfAsked(page, 'bravo', 'alpha')
      return (await sent(page)).join() === 'read,read'
    })
  } finally {
    await page.screenshot({ path: info.outputPath('end.png') }).catch(() => {})
    await app.close()
  }
})
