import { test } from '@playwright/test'
import { isInstalled, startApp } from './driver'
import type { Bridge } from '../../src/shared/types'

test.skip(!isInstalled('claude'), 'needs Claude Code on this computer')

test('remarks on two files arrive at Claude Code as one message, and Enter sends them', async ({}, info) => {
  const app = await startApp()
  try {
    const agent = await app.agent('claude', 'remarks')
    // What remarkText() makes of two remarks
    const code = '`export function listOrders(`'
    const text =
      `Please fix these 2 points: src/orders.js:8 ${code} Limit pageSize to 100. | test/customers.js:10 ${code} ` +
      'Change nothing and use no tool. Only answer with FILES: and the names of the two files without their folders.'
    await agent.open()
    // As App.tsx sends it: the text at once, and Enter 400 ms later
    await app.page.evaluate(async (line) => {
      const bridge = (window as unknown as { ostio: Bridge }).ostio
      const id = await new Promise<string>((done) => bridge.onTerminals((list) => list[0] && done(list[0].id)))
      await bridge.writeTerminal(id, line)
      await new Promise((done) => setTimeout(done, 400))
      await bridge.writeTerminal(id, '\r')
    }, text)
    await agent.until('the answer names both files', async () =>
      /FILES:\s*\W*orders\.js\W+(and\s+\W*)?customers\.js/i.test(await agent.screen())
    )
  } finally {
    await app.page.screenshot({ path: info.outputPath('end.png') }).catch(() => {})
    await app.close()
  }
})
