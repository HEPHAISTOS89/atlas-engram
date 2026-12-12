// Smoke a clean, anonymous visitor session. Never reuse a profile or upload a file.
// Only run against a loopback build or the public portfolio deployment.
import { chromium, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import assert from 'node:assert/strict'
const root = process.env.BASE || 'https://hephaistos89.github.io/atlas-engram/'
const host = new URL(root)
assert.ok(!host.username && !host.password && !host.search && !host.hash && root.endsWith('/'))
assert.ok(
  ['127.0.0.1', 'localhost'].includes(host.hostname) ||
    root === 'https://hephaistos89.github.io/atlas-engram/',
)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({
  locale: 'en-US',
  reducedMotion: 'reduce',
  viewport: { width: 1440, height: 900 },
})
const page = await ctx.newPage()
const result = {
  root,
  at: new Date().toISOString(),
  browser: browser.version(),
  errors: [],
  modelFiles: [],
  gets: 0,
  checks: [],
  passed: false,
}
const checks = result.checks
const wait = { timeout: 135000 }
page.setDefaultTimeout(35000)
const b = (name) => page.getByRole('button', { name, exact: true })
const go = (route) => page.goto(root + '#/' + route)
const ask = async (q) => {
  if (q) await page.getByLabel('Investigation question').fill(q)
  await b('Run investigation').click()
  await expect(page.locator('.activity')).toContainText('Historian', wait)
}
mkdirSync('work/smoke', { recursive: true })
const shot = async (name) => page.screenshot({ path: 'work/smoke/' + name + '.png' })
try {
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) {
      if (r.method() !== 'GET' || !r.url().startsWith(root))
        result.errors.push('off-site or non-GET request')
      else result.gets++
    }
  })
  ctx.on('response', (r) => {
    if (r.status() >= 400) result.errors.push('HTTP ' + r.status() + ' for ' + r.request().resourceType())
    if (r.ok() && r.url().endsWith('.onnx')) result.modelFiles.push(r.url().split('/').at(-1))
  })
  page.on('pageerror', (e) => result.errors.push(e.message.slice(0, 140)))
  const home = await page.goto(root, { timeout: 90000 })
  assert.ok(home.ok())
  await expect(page.locator('.armillary .space-stage[data-ready] canvas')).toBeVisible(wait)
  await page.evaluate(() => document.fonts.ready)
  await shot('cover')
  checks.push('Public web app and WebGL home without sign-in')
  await page.locator('.home-row.highlight').click()
  await ask()
  await expect(page.locator('.answer')).toContainText('2 of 3')
  await expect(page.locator('.activity')).toContainText('positive similarities')
  await expect(page.locator('.activity')).toContainText('Independent audit')
  await expect(page.locator('.activity')).toContainText('Skeptic')
  await shot('result')
  await page
    .getByRole('button', { name: /Open reference/ })
    .first()
    .click()
  await expect(page.locator('.cited-value')).toContainText('$27,573,000,000')
  await shot('citation')
  await page.keyboard.press('Escape')
  await b('Trace calculation').first().click()
  await expect(page.locator('.finding')).toContainText('0.847 pp')
  checks.push('MiniLM, three-issuer growth, two reviews, numeric citation and live calculation')
  await go('finance/stress')
  await page.getByRole('checkbox', { name: /FY2026/ }).check()
  await expect(page.locator('.map-node.core')).toContainText('Unknown')
  await page.getByRole('link', { name: 'Time machine' }).click()
  await page.getByText('Compare two dates').click()
  await page.getByLabel('Comparison cutoff').fill('2026-11-02')
  await expect(page.locator('.time-pair')).toContainText('Evidence withheld')
  await b('Restore withheld sources').click()
  await expect(page.locator('.time-pair b')).toHaveText(['Unknown', 'Yes'])
  await shot('dates')
  checks.push('Scoped withdrawal, recovery and two disclosures')
  await go('network/stress')
  await b('Staff loss').click()
  await b('Data systems').click()
  await expect(page.locator('.impact strong')).toHaveText('Unknown')
  await b('Restore all').click()
  await expect(page.locator('.impact strong')).toHaveText('Yes')
  checks.push('Synthetic team removal and restore')
  await go('network/sources')
  await b('Conflicts').click()
  await page.getByLabel('Claim to check').fill('The Harbor release was approved for deployment.')
  await b('Check claim').click()
  await expect(page.locator('[data-verdict="Possible conflict"]').first()).toBeVisible(wait)
  await expect(page.locator('[data-verdict="Possible support"]').first()).toBeVisible(wait)
  checks.push('Local NLI agreed and disputed passages')
  await page.goto(root)
  await b('New project').click()
  await page.getByLabel('Project name').fill('Anonymous synthetic trial')
  await b('Create & add source').click()
  const count = randomInt(101, 980)
  await page
    .locator('#note')
    .fill(
      'The first Northern Archive convention took place in Lisbon. The volunteers gathered to discuss translation.\nArchive size: ' +
        count +
        ' units',
    )
  await page.getByLabel('Source title').fill('Convention ledger')
  await page.getByRole('dialog').getByRole('button', { name: 'Add source' }).click()
  await page.getByRole('link', { name: 'Investigate' }).click()
  await ask('Which city hosted the first Northern Archive convention?')
  await expect(page.locator('.proposal strong').first()).toHaveText('Lisbon', wait)
  await page.reload()
  await expect(page.locator('.proposal')).toContainText('Lisbon', wait)
  await ask('Archive size')
  await expect(page.locator('.answer')).toContainText(count + ' units', wait)
  await expect(page.locator('.inspector')).toContainText('Investigation history · 2')
  result.generatedValue = count
  checks.push('New local record, extractive answer, reload and a random numeric value')
  await go('evaluation')
  await expect(page.locator('.rank-plot')).toContainText('82.0%')
  await b('Reproduce').click()
  await b('Run 44 probes').click()
  await expect(page.locator('.replay-summary')).toContainText('44 of 44 passed', wait)
  checks.push('Evaluation and 44 fresh probes')
  assert.equal(new Set(result.modelFiles).size, 3)
  assert.deepEqual(result.errors, [])
  result.passed = true
} finally {
  if (!result.passed) await shot('failure').catch(() => {})
  await browser.close()
  writeFileSync('work/smoke/result.json', JSON.stringify(result, null, 2))
  console.log(result)
}
