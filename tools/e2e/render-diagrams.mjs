// Render every ```mermaid block in docs/reports/*.md to a PNG (REPORTS tooling).
// Uses the locally installed mermaid package in Microsoft Edge via Playwright.
// Output: deliverables/figures/diagrams/<sha1>.png, named by a hash of the source.
import { chromium } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const reports = join(root, 'docs', 'reports')
const out = join(root, 'deliverables', 'figures', 'diagrams')
mkdirSync(out, { recursive: true })

const blocks = []
for (const f of readdirSync(reports).filter((n) => n.endsWith('.md'))) {
  const text = readFileSync(join(reports, f), 'utf8').replace(/\r\n/g, '\n')
  // Slide diagrams use a large font so they stay readable from the back of a room.
  const large = f === 'deck-diagrams.md'
  for (const m of text.matchAll(/```mermaid\n([\s\S]*?)```/g)) blocks.push({ file: f, src: m[1].trim(), large })
}
const mermaidJs = join(here, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js')

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' })
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 2400, height: 2200 } })
await page.setContent(`<!doctype html><html><body style="margin:0;background:#fff">
  <div id="c" style="display:inline-block;padding:16px"></div></body></html>`)
await page.addScriptTag({ path: mermaidJs })
await page.waitForFunction(() => window.mermaid)
await page.evaluate(() =>
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    themeVariables: {
      primaryColor: '#EEF4FF', primaryBorderColor: '#2F6BFF', primaryTextColor: '#0B0B0F',
      lineColor: '#4B5563', fontFamily: 'Segoe UI, Arial, sans-serif', fontSize: '15px',
    },
    flowchart: { htmlLabels: false }, securityLevel: 'strict',
  }),
)
let ok = 0
const failed = []
for (const [i, b] of blocks.entries()) {
  const name = createHash('sha1').update(b.src).digest('hex').slice(0, 12) + (b.large ? '-lg' : '-hd') + '.png'
  const target = join(out, name)
  if (existsSync(target)) { ok++; continue }
  try {
    await page.evaluate(async ({ src, id, large }) => {
      window.mermaid.initialize({ startOnLoad: false, theme: 'base', securityLevel: 'strict', flowchart: { htmlLabels: false },
        themeVariables: { primaryColor: '#EEF4FF', primaryBorderColor: '#2F6BFF', primaryTextColor: '#0B0B0F', lineColor: '#4B5563',
          fontFamily: 'Segoe UI, Arial, sans-serif', fontSize: large ? '26px' : '15px' } })
      const { svg } = await window.mermaid.render(id, src)
      const c = document.getElementById('c')
      c.innerHTML = svg
      // Scale the vector SVG up before rasterising so it stays sharp when
      // placed large: slides about 2200 CSS px wide, report figures about
      // 2000 px on the long side (x2 device pixels in both cases).
      const el = c.querySelector('svg')
      const vb = el.viewBox.baseVal
      const scale = large ? Math.min(2200 / vb.width, 1250 / vb.height) : Math.max(1, 2000 / Math.max(vb.width, vb.height))
      el.style.maxWidth = 'none'
      el.setAttribute('width', String(Math.round(vb.width * scale)))
      el.setAttribute('height', String(Math.round(vb.height * scale)))
    }, { src: b.src, id: `d${i}`, large: b.large })
    await page.locator('#c').screenshot({ path: target })
    ok++
  } catch (e) {
    failed.push(`${b.file} block ${i}: ${String(e).slice(0, 160)}`)
  }
}
await browser.close()
console.log(`rendered ${ok}/${blocks.length} diagrams`)
for (const f of failed) console.log('FAILED', f)
if (failed.length) process.exitCode = 1
