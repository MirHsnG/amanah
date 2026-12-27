// FR-APR-01..05 and FR-SHR-07 in a real browser, on the seeded demo data:
// restricting a shared file forces a key rotation, then 2 of 3 approvers
// let a requester download exactly once.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { logIn, type Account } from './flows'

function demo(user: string): Account {
  const text = readFileSync(join(process.env.E2E_DATA_DIR!, 'demo-credentials.txt'), 'utf8')
  const block = text.split(`[${user}]`)[1].split('\n\n')[0]
  const get = (k: string) => block.match(new RegExp(`${k}\\s*=\\s*(.+)`))![1].trim()
  return { name: user, email: get('email'), password: get('password'), secret: get('totp'), step: 0 }
}

async function as(browser: import('@playwright/test').Browser, user: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  pages.push(page)
  await test.step(`log in as ${user}`, () => logIn(page, demo(user)))
  return page
}

const FILE = 'Quarterly-Report.pdf'

const pages: Page[] = []

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) {
    for (const [i, p] of pages.entries()) {
      await p.screenshot({ path: info.outputPath(`page-${i}.png`), fullPage: true }).catch(() => undefined)
    }
  }
})

test('FR-APR: restrict (with rotation), request, 2-of-3 approve, single download', async ({ browser }) => {
  test.setTimeout(420_000)
  const alice = await as(browser, 'alice')
  // The seeded report lives in alice's encrypted "Projects" folder.
  await alice.getByText('Projects', { exact: true }).first().click()
  await expect(alice.getByText(FILE).first()).toBeVisible()
  await alice.getByRole('button', { name: `Actions for ${FILE}` }).click()
  await alice.getByRole('menuitem', { name: 'Change classification' }).click()
  await alice.getByRole('radio').nth(3).check()
  for (const [i, who] of ['carol', 'mallory', 'victim'].entries()) {
    await alice.getByLabel(`Approver ${i + 1}`).fill(`${who}@amanah.test`)
    await alice.getByRole('button', { name: 'Find' }).nth(i).click()
    await alice.getByText('I verified this').nth(i).click()
  }
  await alice.getByRole('button', { name: 'Save' }).click()
  // Bob still holds the key, so the server demands a rotation first (D-16, SDS 5.9).
  await alice.getByRole('button', { name: 'Rotate key and remove everyone else' }).click()
  await expect(alice.getByRole('dialog')).toBeHidden({ timeout: 60_000 })
  const fileId = await alice.evaluate(async () => {
    const rows = await (await fetch('/api/files?scope=mine', { credentials: 'same-origin' })).json()
    return rows.find((r: { classification: string }) => r.classification === 'restricted')?.id as string
  })
  expect(fileId).toBeTruthy()

  const bob = await as(browser, 'bob')
  await bob.getByRole('link', { name: 'Approvals', exact: true }).click()
  await bob.getByLabel('File id').fill(fileId)
  await bob.getByLabel('Reason').or(bob.locator('textarea')).first().fill('Need the Q3 numbers for the audit <b>now</b>')
  await bob.getByRole('button', { name: /request/i }).click()

  for (const approver of ['carol', 'victim']) {
    const p = await as(browser, approver)
    await p.getByRole('link', { name: 'Approvals', exact: true }).click()
    await expect(p.getByText('Need the Q3 numbers for the audit <b>now</b>')).toBeVisible() // shown as text (INV-14)
    await p.getByRole('button', { name: 'Approve' }).first().click()
    // The approver checks the requester's key fingerprint before re-wrapping (FR-APR-04).
    await p.getByText('I verified it').first().click()
    await p.getByRole('button', { name: 'Confirm approval' }).click()
    await expect(p.getByRole('button', { name: 'Approve' })).toHaveCount(0)
  }

  await bob.getByRole('tab', { name: /my requests/i }).click()
  const dl = bob.waitForEvent('download')
  await bob.getByRole('button', { name: 'Download once' }).click()
  const d = await dl
  expect(d.suggestedFilename()).toBe(FILE)
  expect(readFileSync((await d.path())!).subarray(0, 4).toString()).toBe('%PDF')
  // Single use: the grant is spent.
  await expect(bob.getByRole('button', { name: 'Download once' })).toHaveCount(0, { timeout: 15_000 })
})
