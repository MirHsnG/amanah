import { expect, type Page } from '@playwright/test'
import { secretFromUri, totp } from './totp'

export interface Account {
  name: string
  email: string
  password: string
  secret: string
  step: number // last TOTP step offset used (codes cannot be replayed)
}

export async function signUp(page: Page, name: string): Promise<Account> {
  const email = `${name.toLowerCase()}.${Date.now()}@amanah.test`
  const password = `Correct horse battery staple ${name} 2026!`
  await page.goto('/signup')
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('checkbox').first().check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Save your recovery key')).toBeVisible({ timeout: 60_000 })
  await page.getByText('I saved my recovery key').click()
  const reg = page.waitForResponse((r) => r.url().endsWith('/api/auth/register'))
  await page.getByRole('button', { name: 'Create account' }).click()
  const uri = (await (await reg).json()).otpauth_uri as string
  const secret = secretFromUri(uri)
  usedSteps.set(email, Math.floor(Date.now() / 30_000))
  await page.getByPlaceholder('123456').fill(totp(secret))
  await page.getByRole('button', { name: 'Verify and activate' }).click()
  await expect(page.getByText('Your backup codes')).toBeVisible()
  await page.getByRole('button', { name: 'Continue to Amanah' }).click()
  await expect(page).toHaveURL(/\/app$/)
  return { name, email, password, secret, step: 0 }
}

// Last TOTP time step used per account: the server rejects any step at or
// before the last one (replay guard) and accepts at most one step ahead.
const usedSteps = new Map<string, number>()

async function freshCode(acc: Account): Promise<string> {
  const now = Math.floor(Date.now() / 30_000)
  // Unknown history: assume the current step may be spent (the demo seed uses it).
  let step = Math.max(now, (usedSteps.get(acc.email) ?? now) + 1)
  if (step > now + 1) {
    await new Promise((r) => setTimeout(r, (step - 1) * 30_000 - Date.now() + 1500))
    step = Math.max(Math.floor(Date.now() / 30_000), step)
  }
  usedSteps.set(acc.email, step)
  return totp(acc.secret, step * 30_000)
}

export async function logIn(page: Page, acc: Account): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(acc.email)
  await page.getByLabel('Password').fill(acc.password)
  const submit = page.getByRole('button', { name: /log in|continue|sign in/i })
  await submit.click()
  const codeField = page.getByPlaceholder('123456')
  // The Attack Lab's brute-force card exhausts the per-IP login limit (10/min):
  // wait out the window and try again, as a real user would.
  for (let attempt = 0; attempt < 2; attempt++) {
    const limited = page.getByText(/too many requests/i)
    await expect(codeField.or(limited).first()).toBeVisible({ timeout: 30_000 })
    if (await codeField.isVisible()) break
    await page.waitForTimeout(62_000)
    await submit.click()
  }
  await codeField.fill(await freshCode(acc))
  await page.getByRole('button', { name: /verify|continue|sign in/i }).click()
  await expect(page).toHaveURL(/\/app/)
}

export async function uploadFile(page: Page, name: string, body: string): Promise<void> {
  await page.getByRole('button', { name: 'Upload' }).first().click()
  await page.locator('input[type=file]').last().setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(body) })
  await expect(page.getByLabel('Done').first()).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press('Escape')
  await expect(page.getByText(name).first()).toBeVisible()
}
