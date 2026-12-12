import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test('Evaluation lab switches measures and can rerun the symbolic study with fresh records', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText('Evaluation', { exact: true }).click()
  await expect(page.locator('.rank-plot')).toContainText('82.0%')
  await page.getByRole('button', { name: 'nDCG@10', exact: true }).click()
  await expect(page.locator('.rank-plot')).toContainText('0.710')
  await page.getByRole('button', { name: 'Passages' }).click()
  await expect(page.locator('.rank-plot')).toContainText('188 claims')
  await page.getByRole('button', { name: 'Answers' }).click()
  await expect(page.getByRole('table')).toContainText('44')
  await expect(page.getByRole('table')).toContainText('Qwen')
  await page.getByText('Can it find the right financial rows?').click()
  await expect(page.locator('.study-layout aside details[open]')).toContainText('883 FinQA')
  await expect(page.locator('.study-layout aside details[open]')).toContainText('74.2%')
  await page.getByRole('button', { name: 'Scale' }).click()
  await expect(page.getByRole('table')).toContainText('24,000')
  await page.getByRole('button', { name: 'Rank', exact: true }).click()
  await expect(page.getByRole('table')).toContainText('240 timed')
  await page.getByRole('button', { name: 'Reproduce' }).click()
  await page.getByLabel('Seed', { exact: true }).fill('8000372')
  await page.getByRole('button', { name: 'Run 44 probes' }).click()
  await expect(page.locator('.replay-summary')).toContainText('of 44 passed · seed 8000372')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Results' }).click()
  const result = JSON.parse(await readFile(await (await dl).path(), 'utf8'))
  expect(result.items).toHaveLength(44)
  expect(result.seed).toBe('8000372')
  expect(result.items.every((x: { answer: string }) => x.answer.length > 0)).toBe(true)
})

test('An improvised difference in growth creates a navigable and reversible dependency tree', async ({
  page: p,
}) => {
  test.setTimeout(100000)
  await p.goto('/#/portfolio/investigate')
  await p
    .getByLabel('Investigation question')
    .fill('Compare Alphabet revenue and net income growth from FY2021 to FY2024')
  await p.getByRole('button', { name: 'Run investigation' }).click()
  await expect(p.locator('.answer')).toBeVisible({ timeout: 50000 })
  await p.getByRole('button', { name: 'Trace calculation' }).first().click()
  await expect(p.locator('.finding')).toContainText('2021')
  await p.getByRole('button', { name: /Break the conclusion/i }).click()
  await p.getByText('Find critical evidence', { exact: true }).click()
  await p.locator('.experiment .item').first().click()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await p.getByRole('button', { name: 'Restore all' }).click()
  await expect(p.locator('.impact strong')).not.toHaveText('Unknown')
})
