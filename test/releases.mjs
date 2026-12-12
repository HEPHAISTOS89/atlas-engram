// Import the original public PDFs (not the intermediate research packet).
// Keep local files on loopback. Fail closed if a publisher changed the bytes.
import { chromium, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const url = process.env.BASE || 'http://127.0.0.1:4311/'
const endpoint = new URL(url)
assert.ok(['localhost', '127.0.0.1'].includes(endpoint.hostname))
const files = JSON.parse(await readFile('docs/measurements/release.json', 'utf8')).cases
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = []
try {
  for (const { file, entity, sha256 } of files) {
    const raw = await readFile('work/blind/' + file)
    assert.equal(createHash('sha256').update(raw).digest('hex'), sha256)
    const ctx = await browser.newContext({
      locale: 'en-US',
      reducedMotion: 'reduce',
      viewport: { width: 1440, height: 920 },
    })
    const p = await ctx.newPage()
    const errors = []
    await ctx.route('**/*', (route) => {
      const target = new URL(route.request().url())
      if (
        target.protocol.startsWith('http') &&
        (target.origin !== endpoint.origin || route.request().method() !== 'GET')
      ) {
        errors.push('unexpected request')
        return route.abort()
      }
      return route.continue()
    })
    p.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => p.getByRole('button', { name, exact: true })
    await p.goto(url)
    await button('New project').click()
    await p.getByLabel('Project name').fill('Fiscal periods')
    await button('Create & add source').click()
    await p
      .getByLabel('Choose source file')
      .setInputFiles({ name: file, mimeType: 'application/pdf', buffer: raw })
    await expect(p.locator('.file-name')).toContainText(file, { timeout: 35000 })
    await p.getByText('Set context for tables or reports').click()
    await p.getByLabel('Company or subject').fill(entity)
    await p.getByLabel('Valid from').fill('2025-12-31')
    await p.getByLabel('Known from').fill('2026-03-31')
    await p.getByRole('dialog').getByRole('button', { name: 'Add source', exact: true }).click()
    await p.getByRole('link', { name: 'Investigate' }).click()
    const [period, ratio, sourcePage] =
      file === 'netflix.pdf' ? ['Q3 FY2025', '28.2203%', 'Page 12'] : ['Q4 FY2025', '17.2952%', 'Page 2']
    const question = 'What was the ' + entity + ' operating margin in ' + period + '?'
    await p.getByLabel('Investigation question').fill(question)
    await button('Run investigation').click()
    await expect(p.locator('.answer')).toContainText(ratio, { timeout: 120000 })
    await expect(p.locator('.activity')).toContainText('Independent audit')
    await expect(p.locator('.activity')).toContainText('Historian')
    await p
      .getByRole('button', { name: /Open reference/ })
      .first()
      .click()
    const quote = p.locator('dialog .highlighted')
    await expect(quote).toContainText(sourcePage)
    await expect(quote.locator('.cited-value')).toContainText(period)
    await p.screenshot({ path: 'work/' + file + '.png' })
    await p.reload()
    await expect(p.locator('.answer')).toContainText(ratio)
    await ctx.close()
    assert.deepEqual(errors, [])
    results.push({ file, sha256, question, ratio, sourcePage, errors, retainedAfterReload: true })
  }
  assert.equal(results.length, 2)
  console.log(JSON.stringify({ version: browser.version(), results }, null, 2))
} finally {
  await browser.close()
}
