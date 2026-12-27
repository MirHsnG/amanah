import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { signUp, uploadFile } from './flows'

test('AC-02 (part): sign up with mandatory TOTP, upload, verified download', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await signUp(page, 'Alice')
  await uploadFile(page, 'hello-amanah.txt', 'zero-knowledge works')
  await page.getByRole('button', { name: /Actions for hello-amanah.txt/ }).click()
  const dl = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Download' }).or(page.getByRole('button', { name: 'Download' })).first().click()
  const download = await dl
  expect(download.suggestedFilename()).toBe('hello-amanah.txt')
  expect(readFileSync((await download.path())!, 'utf8')).toBe('zero-knowledge works')
  // No CSP violations or uncaught errors in the console.
  expect(errors.filter((e) => /Content Security Policy|Uncaught/i.test(e))).toEqual([])
})
