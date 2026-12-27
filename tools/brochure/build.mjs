// Render the tri-fold brochure to PDF (screen + print with 3 mm bleed) and PNG previews.
// Uses Playwright from tools/e2e. Numbers come from docs/reports/metrics.md (G-2).
import { chromium } from '../e2e/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const out = join(root, 'deliverables')
const metrics = readFileSync(join(root, 'docs/reports/metrics.md'), 'utf8')
const info = readFileSync(join(root, 'docs/project-info.md'), 'utf8')
const grab = (re, d) => (metrics.match(re) || [null, d])[1]
const video = (info.match(/Demo video URL[^|]*\|\s*([^|]+)\|/) || [])[1]?.trim()
const nums = {
  __ATTACKS__: grab(/\*\*Total\*\* \| \*\*(\d+ of \d+)/, '?'),
  __BACKEND__: grab(/Backend tests[^|]*\| \*\*(\d+) passed/, '?'),
  __COVERAGE__: grab(/Backend line coverage \| \*\*(\d+%)/, '?'),
  __FRONTEND__: grab(/Frontend unit tests[^|]*\| \*\*(\d+) passed/, '?'),
  __E2E__: grab(/End-to-end tests[^|]*\| \*\*(\d+) passed/, '?'),
  __QR_REPO__: '../../deliverables/figures/qr-repo.png',
  __VIDEO_LINE__: video && !video.includes('[TODO]') ? `Demo video: ${video}` : 'Demo video: link in the repository README',
}
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' })
for (const mode of ['screen', 'print']) {
  let html = readFileSync(join(here, 'brochure.html'), 'utf8').replace('__MODE__', mode)
  for (const [k, v] of Object.entries(nums)) html = html.replaceAll(k, v)
  const file = join(here, `.render-${mode}.html`)
  writeFileSync(file, html)
  const page = await browser.newPage({ viewport: { width: 1123, height: 794 }, deviceScaleFactor: 2 })
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(() => document.fonts.ready)
  const pdf = join(out, `Amanah-Brochure-${mode}.pdf`)
  await page.pdf({ path: pdf, printBackground: true, preferCSSPageSize: true })
  if (mode === 'screen') {
    mkdirSync(out, { recursive: true })
    const sheets = await page.locator('.sheet').all()
    await sheets[0].screenshot({ path: join(out, 'Amanah-Brochure-preview-outside.png') })
    await sheets[1].screenshot({ path: join(out, 'Amanah-Brochure-preview.png') })
  }
  await page.close()
  console.log('wrote', pdf)
}
await browser.close()
