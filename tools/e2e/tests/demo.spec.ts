// Runs against the seeded demo data: Attack Lab, tamper detection, and the
// screenshots used in the report and slides (deliverables/figures).
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { logIn, type Account } from './flows'

const FIG = resolve(dirname(fileURLToPath(import.meta.url)), '../../../deliverables/figures')

function demoAccount(user: string): Account {
  const text = readFileSync(join(process.env.E2E_DATA_DIR!, 'demo-credentials.txt'), 'utf8')
  const block = text.split(`[${user}]`)[1].split('\n\n')[0]
  const get = (k: string) => block.match(new RegExp(`${k}\\s*=\\s*(.+)`))![1].trim()
  return { name: user, email: get('email'), password: get('password'), secret: get('totp'), step: 0 }
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(FIG, `${name}.png`) })
}

async function nav(page: Page, label: string) {
  await page.getByRole('link', { name: label, exact: true }).first().click()
}

async function api(page: Page, method: string, path: string) {
  return page.evaluate(
    async ({ method, path }) => {
      const csrf = document.cookie.split('; ').find((c) => c.startsWith('amanah_csrf='))?.split('=')[1] ?? ''
      const r = await fetch(path, { method, headers: { 'X-CSRF-Token': csrf }, credentials: 'same-origin' })
      return r.status
    },
    { method, path },
  )
}

test.describe.configure({ mode: 'serial' })

test('AC-10: every automated Attack Lab card is blocked; AC-04 chain verification', async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage()
  await logIn(admin, demoAccount('admin'))
  await nav(admin, 'Dashboard')
  await expect(admin.getByText(/Users/).first()).toBeVisible()
  await shot(admin, 'admin-dashboard')
  await nav(admin, 'Attack Lab')
  await admin.getByRole('button', { name: 'Run all' }).click()
  const summary = admin.getByText(/\d+ of \d+ attacks blocked/)
  await expect(summary).toBeVisible({ timeout: 120_000 })
  const summaryText = await summary.innerText()
  console.log(`ATTACKLAB ${summaryText}`)
  const [blocked, total] = summaryText.match(/\d+/g)!.map(Number)
  expect(blocked).toBe(total)
  await admin.evaluate(() => window.scrollTo(0, 0))
  await shot(admin, 'attack-lab')
  await admin.getByRole('button', { name: 'Reset lab' }).click()
  await nav(admin, 'Audit Log')
  await admin.getByRole('button', { name: 'Verify chain' }).click()
  await expect(admin.getByText(/Chain intact/)).toBeVisible()
  await shot(admin, 'audit-verify')
})

test('AC-03: a flipped ciphertext byte blocks the recipient download', async ({ browser }) => {
  test.setTimeout(300_000)
  const admin = await (await browser.newContext()).newPage()
  await logIn(admin, demoAccount('admin'))
  expect(await api(admin, 'POST', '/api/admin/lab/tamper-blob')).toBe(200)
  const bob = await (await browser.newContext()).newPage()
  await logIn(bob, demoAccount('bob'))
  await nav(bob, 'Shared with me')
  await expect(bob.getByText('Lab-Target.txt').first()).toBeVisible()
  await bob.getByRole('button', { name: 'Actions for Lab-Target.txt' }).click()
  await bob.getByRole('menuitem', { name: 'Download' }).click()
  await expect(bob.getByText(/integrity check failed/i).first()).toBeVisible()
  await shot(bob, 'integrity-blocked')
  expect(await api(admin, 'POST', '/api/admin/lab/restore')).toBe(200)
})

test('screenshots of the main pages (report and slides)', async ({ browser }) => {
  test.skip(!process.env.E2E_SCREENS, 'set E2E_SCREENS=1 to capture report screenshots')
  test.setTimeout(300_000)
  const pub = await (await browser.newContext()).newPage()
  await pub.goto('/')
  await shot(pub, 'landing')
  await pub.goto('/how-it-works')
  await shot(pub, 'how-it-works')
  await pub.goto('/crypto-lab')
  await pub.getByRole('tab', { name: /ECB/ }).or(pub.getByRole('button', { name: /ECB/ })).first().click()
  await pub.waitForTimeout(800)
  await shot(pub, 'crypto-lab')
  const ecb = pub.locator('canvas')
  if ((await ecb.count()) >= 2) {
    await pub.locator('main').first().screenshot({ path: join(FIG, 'ecb-vs-gcm.png') })
  }

  const alice = await (await browser.newContext()).newPage()
  await logIn(alice, demoAccount('alice'))
  await expect(alice.getByText('meeting-notes.txt').first()).toBeVisible()
  await shot(alice, 'my-files')
  await alice.getByRole('button', { name: 'Actions for meeting-notes.txt' }).click()
  await alice.getByRole('menuitem', { name: 'Share' }).click()
  await alice.getByLabel('Share with').fill('carol@amanah.test')
  await alice.getByRole('button', { name: 'Find' }).click()
  await expect(alice.getByText('Key fingerprint')).toBeVisible()
  await shot(alice, 'share-modal')
  await alice.getByRole('tab', { name: /link/i }).click()
  await alice.getByRole('button', { name: 'Create link' }).click()
  const url = await alice.getByLabel('Share link').inputValue()
  await alice.keyboard.press('Escape')
  await alice.getByRole('dialog').waitFor({ state: 'hidden' }).catch(() => undefined)
  if (await alice.getByRole('dialog').isVisible()) await alice.getByRole('button', { name: 'Close' }).first().click()
  await nav(alice, 'Security Center')
  await shot(alice, 'security-center')
  await nav(alice, 'Approvals')
  await shot(alice, 'approvals')

  const bob = await (await browser.newContext()).newPage()
  await logIn(bob, demoAccount('bob'))
  await nav(bob, 'Shared with me')
  await expect(bob.getByText('Quarterly-Report.pdf').first()).toBeVisible()
  await shot(bob, 'shared-with-me')

  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(url)
  await expect(visitor.getByRole('button', { name: 'Decrypt & Download' })).toBeVisible()
  await shot(visitor, 'share-page')

  const signup = await (await browser.newContext()).newPage()
  await signup.goto('/signup')
  await signup.getByLabel('Full name').fill('Dana Demo')
  await signup.getByLabel('Email').fill(`dana.${Date.now()}@amanah.test`)
  const pw = 'Correct horse battery staple Dana 2026!'
  await signup.getByLabel('Password', { exact: true }).fill(pw)
  await signup.getByLabel('Confirm password').fill(pw)
  await signup.getByRole('checkbox').first().check()
  await signup.getByRole('button', { name: 'Continue' }).click()
  await expect(signup.getByText('Save your recovery key')).toBeVisible({ timeout: 60_000 })
  await shot(signup, 'signup-recovery')
})
