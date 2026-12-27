// Visual review: every main page at desktop and tablet width, written to
// POLISH_DIR (not part of the normal run; set POLISH_DIR to enable).
import { test, type Browser, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { logIn, type Account } from './flows'

const OUT = process.env.POLISH_DIR ?? ''

function demo(user: string): Account {
  const text = readFileSync(join(process.env.E2E_DATA_DIR!, 'demo-credentials.txt'), 'utf8')
  const block = text.split(`[${user}]`)[1].split('\n\n')[0]
  const get = (k: string) => block.match(new RegExp(`${k}\\s*=\\s*(.+)`))![1].trim()
  return { name: user, email: get('email'), password: get('password'), secret: get('totp'), step: 0 }
}

async function snap(page: Page, name: string) {
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true })
}

async function user(browser: Browser, who: string, width: number): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
  await logIn(page, demo(who))
  return page
}

for (const width of [1440, 768]) {
  test(`polish screenshots at ${width}px`, async ({ browser }) => {
    test.skip(!OUT, 'set POLISH_DIR')
    test.setTimeout(400_000)
    const w = `-${width}`
    const pub = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
    for (const [path, name] of [['/', 'landing'], ['/how-it-works', 'how'], ['/security', 'security'], ['/crypto-lab', 'cryptolab'], ['/privacy', 'privacy'], ['/login', 'login'], ['/signup', 'signup'], ['/recover', 'recover'], ['/s/doesnotexist#k=AAAA', 'share-missing']]) {
      await pub.goto(path)
      await snap(pub, name + w)
    }
    const alice = await user(browser, 'alice', width)
    await snap(alice, 'myfiles' + w)
    for (const [label, name] of [['Shared with me', 'shared'], ['Share links', 'links'], ['Approvals', 'approvals'], ['Activity', 'activity'], ['Security Center', 'securitycenter'], ['Privacy & Data', 'privacydata'], ['Settings', 'settings']]) {
      const link = alice.getByRole('link', { name: label, exact: true }).first()
      if (await link.isVisible()) {
        await link.click()
      } else {
        await alice.goto(`/app/${name === 'shared' ? 'shared' : name}`)
      }
      await snap(alice, name + w)
    }
    await alice.getByRole('link', { name: 'My Files', exact: true }).first().click().catch(() => undefined)
    await alice.getByRole('button', { name: 'Upload' }).first().click().catch(() => undefined)
    await snap(alice, 'upload-modal' + w)
    const admin = await user(browser, 'admin', width)
    for (const [label, name] of [['Dashboard', 'admin-dash'], ['Users', 'admin-users'], ['Audit Log', 'admin-audit'], ['Attack Lab', 'admin-lab']]) {
      await admin.getByRole('link', { name: label, exact: true }).first().click().catch(() => undefined)
      await snap(admin, name + w)
    }
  })
}
