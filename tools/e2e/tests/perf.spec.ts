// NFR-PERF-02: time a real encrypt + sign + upload in the browser for 1, 10, 50 MB.
// Prints one PERF line per size; run on demand with PERF=1.
import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { signUp } from './flows'

test('perf: encrypt and upload 1, 10, 50 MB', async ({ page }) => {
  test.skip(!process.env.PERF, 'set PERF=1')
  test.setTimeout(600_000)
  await signUp(page, 'Perf')
  for (const mb of [1, 10, 50]) {
    // A ZIP header keeps the file on the allowlist; the rest is random (incompressible).
    const buf = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), randomBytes(mb * 1024 * 1024 - 4 - 64)])
    const runs: number[] = []
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Upload' }).first().click()
      const t0 = Date.now()
      await page.locator('input[type=file]').last().setInputFiles({ name: `perf-${mb}mb-${i}.zip`, mimeType: 'application/zip', buffer: buf })
      await expect(page.getByLabel('Done').first()).toBeVisible({ timeout: 300_000 })
      runs.push(Date.now() - t0)
      await page.keyboard.press('Escape')
    }
    runs.sort((a, b) => a - b)
    console.log(`PERF ${mb} MB: median ${runs[1]} ms (runs ${runs.join(', ')})`)
  }
})
