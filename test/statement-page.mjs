// From the original cells on one public FinQA development page. Exercise
// file import with NO amount metadata, direct amount, audited comparison
// and the physical row. Uses a disposable profile and loopback only.
import { chromium, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const url = process.env.BASE || 'http://127.0.0.1:4311/'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname))
const bytes = readFileSync('work/fin-dev.json')
const digest = createHash('sha256').update(bytes).digest('hex')
assert.equal(digest, 'a847fb7e0d61a3125a1e2909852df6b89f1ee64d2c5ff1bf689e332214deee51')
const filename = 'IP/2007/page_31.pdf'
const data = JSON.parse(bytes).find((x) => x.filename === filename).table_ori
const csv = data
  .map((r) => r.map((v) => '"' + v.replace(/<\/?i>/g, '').replaceAll('"', '""') + '"').join(','))
  .join('\n')
const browser = await chromium.launch({ channel: 'chrome' })
const results = []
try {
  for (const width of [1440, 375]) {
    const p = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (u.protocol.startsWith('http') && u.origin !== new URL(url).origin) {
        errors.push('external request')
        return route.abort()
      }
      return route.continue()
    })
    const button = (name) => p.getByRole('button', { name, exact: true })
    await p.goto(url)
    await button('New project').click()
    await p.getByLabel('Project name').fill('Financial table')
    await button('Create & add source').click()
    await p
      .getByLabel('Choose source file')
      .setInputFiles({ name: 'IP-2007.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await expect(p.locator('.file-name')).toContainText('IP-2007.csv')
    await p.getByText('Set context for tables or reports').click()
    await p.getByLabel('Company or subject').fill('International Paper')
    await p.getByRole('dialog').getByRole('button', { name: 'Add source', exact: true }).click()
    await p.getByRole('link', { name: 'Investigate' }).click()
    const q = p.getByLabel('Investigation question'),
      answer = p.locator('.answer')
    await q.fill('International Paper · Revenue FY2007')
    await button('Run investigation').click()
    await expect(answer).toContainText('$5,245,000,000', { timeout: 30000 })
    await answer.locator('.excerpt').filter({ hasText: '$5,245' }).first().click({ timeout: 6000 })
    await expect(p.locator('.highlighted')).toContainText('$5,245')
    await expect(p.getByRole('dialog')).toContainText('2007 · Line 2')
    await p.keyboard.press('Escape')
    await q.fill('What was International Paper’s revenue growth from 2006 to 2007?')
    await button('Run investigation').click()
    await expect(answer).toContainText('6.4975%', { timeout: 30000 })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    results.push({
      width,
      amountUSD: 5245000000,
      growthPercent: 6.4975,
      location: 'Record 2 · 2007 · Line 2',
      errors,
    })
    await p.close()
  }
  console.log(
    JSON.stringify(
      { digest, filename, source: 'FinQA dev table_ori → CSV, issuer supplied, no amount hints', results },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
