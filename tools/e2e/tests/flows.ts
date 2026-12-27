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
  await page.getByPlaceholder('123456').fill(totp(secret))
  await page.getByRole('button', { name: 'Verify and activate' }).click()
  await expect(page.getByText('Your backup codes')).toBeVisible()
  await page.getByRole('button', { name: 'Continue to Amanah' }).click()
  await expect(page).toHaveURL(/\/app$/)
  return { name, email, password, secret, step: 0 }
}

export async function logIn(page: Page, acc: Account): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(acc.email)
  await page.getByLabel('Password').fill(acc.password)
  await page.getByRole('button', { name: /log in|continue|sign in/i }).click()
  acc.step += 1 // next 30 s step: the server rejects reuse of a step
  await page.getByPlaceholder('123456').fill(totp(acc.secret, Date.now(), acc.step))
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
