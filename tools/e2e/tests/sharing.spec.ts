import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { signUp, uploadFile } from './flows'

async function openMenu(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

async function expectDownload(page: Page, click: () => Promise<void>, name: string, body: string) {
  const dl = page.waitForEvent('download')
  await click()
  const d = await dl
  expect(d.suggestedFilename()).toBe(name)
  expect(readFileSync((await d.path())!, 'utf8')).toBe(body)
}

test('AC-02: share with a person, recipient downloads with verified sender', async ({ browser }) => {
  const bobPage = await (await browser.newContext()).newPage()
  const bob = await signUp(bobPage, 'Bob')
  const alicePage = await (await browser.newContext()).newPage()
  await signUp(alicePage, 'Alice')
  await uploadFile(alicePage, 'for-bob.txt', 'hello bob')
  await openMenu(alicePage, 'for-bob.txt', 'Share')
  await alicePage.getByLabel('Share with').fill(bob.email)
  await alicePage.getByRole('button', { name: 'Find' }).click()
  await expect(alicePage.getByText('Key fingerprint')).toBeVisible()
  await alicePage.getByText('I verified it').click()
  await alicePage.getByRole('button', { name: /Share with Bob/ }).click()
  await expect(alicePage.getByText('People with access')).toBeVisible()
  await expect(alicePage.getByRole('dialog').getByText('Bob').first()).toBeVisible()

  // In-app navigation: a reload would lock the vault (keys live only in memory).
  await bobPage.getByRole('link', { name: 'Shared with me' }).click()
  await expect(bobPage.getByText('for-bob.txt').first()).toBeVisible()
  await expectDownload(bobPage, () => openMenu(bobPage, 'for-bob.txt', 'Download'), 'for-bob.txt', 'hello bob')
  await expect(bobPage.getByText(/Verified sender/i).first()).toBeVisible()
})

test('FR-LNK-01..03: password share link opened by a visitor', async ({ browser }) => {
  const alicePage = await (await browser.newContext()).newPage()
  await signUp(alicePage, 'Alice')
  await uploadFile(alicePage, 'linked.txt', 'via link')
  await openMenu(alicePage, 'linked.txt', 'Share')
  await alicePage.getByRole('tab', { name: /link/i }).click()
  await alicePage.getByText('Password protect').click()
  await alicePage.getByLabel('Link password').fill('open sesame 42')
  await alicePage.getByRole('button', { name: 'Create link' }).click()
  const url = await alicePage.getByLabel('Share link').inputValue()
  expect(url).toMatch(/\/s\/[A-Za-z0-9_-]+#k=[A-Za-z0-9_-]{43}$/)

  const visitor = await (await browser.newContext()).newPage()
  const requests: string[] = []
  visitor.on('request', (r) => requests.push(r.url() + (r.postData() ?? '')))
  await visitor.goto(url)
  await visitor.getByLabel('Password').fill('open sesame 42')
  await visitor.getByRole('button', { name: /unlock|open|continue/i }).click()
  await expectDownload(visitor, () => visitor.getByRole('button', { name: 'Decrypt & Download' }).click(), 'linked.txt', 'via link')
  // The fragment secret never leaves the browser (FR-LNK-02).
  const secret = url.split('#k=')[1]
  expect(requests.some((r) => r.includes(secret))).toBe(false)
})

test('FR-LNK-06: anonymous Quick Share from the landing page', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'quick.txt', mimeType: 'text/plain', buffer: Buffer.from('anonymous drop') })
  await page.getByRole('button', { name: 'Encrypt & Get Link' }).click()
  const url = await page.getByLabel('Share link').inputValue()
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(url)
  await expect(visitor.getByText(/Anonymous/).first()).toBeVisible()
  await expectDownload(visitor, () => visitor.getByRole('button', { name: 'Decrypt & Download' }).click(), 'quick.txt', 'anonymous drop')
})
