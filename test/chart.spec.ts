import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

// The packet contains numbers and provenance only. No question, chart, or saved answer.
test('A new collection drives the signed chart, threshold and per-year citations', async ({ page: p }) => {
  test.setTimeout(90000)
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await b('New project').click()
  await p.getByLabel('Project name').fill('Sector comparison')
  await b('Create & add source').click()
  const file = 'research/canada.atlas.json'
  await p.getByLabel('Choose source file').setInputFiles({
    name: 'dataset.atlas.json',
    mimeType: 'application/json',
    buffer: await readFile(file),
  })
  await b('Add collection').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByRole('link', { name: 'Investigate' }).click()
  const source = p.locator('.inquiry-scope .item').first()
  await source.click()
  await expect(p.locator('dialog .raw-text')).toContainText('Net income')
  await p.keyboard.press('Escape')
  const q = p.getByLabel('Investigation question')
  await q.fill('')
  await expect(b('Run investigation')).toBeDisabled()
  await q.fill(
    'Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?',
  )
  await q.press('Enter')
  await expect(p.locator('.answer')).toContainText('1 of 3 comparable series: TD Bank Group', {
    timeout: 50000,
  })
  const chart = p.getByRole('region', { name: 'Growth comparison' })
  await expect(chart.locator('.change-row')).toHaveCount(6)
  const negative = chart.locator('.growth-group').filter({ hasText: 'Shopify' })
  await expect(negative.locator('.change-row').first()).toContainText('-39.03%')
  const bars = await chart
    .locator('.change-row b')
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width))
  expect(bars[2] / bars[0]).toBeCloseTo(39.0292 / 135.3611, 2)
  const refs = chart.getByRole('button', { name: /^Open reference/ })
  await expect(refs).toHaveCount(12)
  await negative.locator('.change-row').first().locator('button').first().click()
  await expect(p.locator('.highlighted .cited-value')).toContainText('2,019,000,000')
  await p.keyboard.press('Escape')
  await expect(chart).toHaveCount(1)
  await b('Gap').click()
  await expect(chart.locator('.gap-key')).toContainText('Threshold > 100 pp')
  await expect(chart.locator('.growth-gap strong')).toHaveText(['+91.65 pp', '-69.16 pp', '+113.83 pp'])
  await expect(chart.locator('.cutoff')).toHaveCount(3)
  await p.setViewportSize({ width: 320, height: 780 })
  await b('Inputs for TD Bank Group').click()
  await expect(chart.locator('.growth-values')).toContainText('8,842,000,000 CAD')
  await b('Show cited rates').click()
  await expect(b('Rates')).toHaveAttribute('aria-pressed', 'true')
  await expect(refs).toHaveCount(12)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await p.reload()
  await expect(chart.locator('.change-row')).toHaveCount(6)
  await b('Trace calculation').first().click()
  await expect(p.locator('.finding')).toContainText('91.6464')
})
