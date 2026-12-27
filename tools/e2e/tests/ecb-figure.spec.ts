// Report figure: Crypto Lab ECB vs GCM after encryption (run with FIGURES=1).
import { test } from '@playwright/test'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIG = resolve(dirname(fileURLToPath(import.meta.url)), '../../../deliverables/figures')

test('figure: ECB vs GCM', async ({ browser }) => {
  test.skip(!process.env.FIGURES, 'set FIGURES=1')
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage()
  await page.goto('/crypto-lab')
  await page.getByRole('tab', { name: /ECB/ }).or(page.getByRole('button', { name: /ECB/ })).first().click()
  await page.getByRole('button', { name: /^Encrypt/ }).click()
  await page.waitForTimeout(2500)
  const card = page.locator('canvas').first().locator('xpath=ancestor::*[contains(@class,"glass") or contains(@class,"rounded-2xl")][1]')
  await (await card.count() ? card : page.locator('main')).screenshot({ path: join(FIG, 'ecb-vs-gcm.png') })
})
