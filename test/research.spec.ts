import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const run = async (p: Page, question?: string) => {
  if (question) await p.getByLabel('Investigation question').fill(question)
  await button(p, 'Run investigation').click()
  await expect(p.locator('.answer')).toBeVisible({ timeout: 50000 })
}
test('R&D investigation: embeddings, cited claims, reviewed alternative, history and report', async ({
  page: p,
}) => {
  test.setTimeout(120000)
  await p.goto('/#/portfolio/investigate')
  await run(p)
  await expect(p.locator('.answer')).toContainText('2 of 3')
  await expect(p.locator('.activity')).toContainText('positive similarities')
  await expect(p.locator('.activity')).toContainText('Skeptic')
  await expect(p.locator('.claim-calculation')).toHaveCount(3)
  await expect(p.locator('.change-row')).toHaveCount(6)
  // A common percentage scale: exactly one largest bar across all six, not
  // a deceptively full bar in the first row of each separate company.
  const widths = await p
    .locator('.change-row b')
    .evaluateAll((nodes) => nodes.map((n) => parseFloat((n as HTMLElement).style.width)))
  expect(widths.filter((w) => Math.abs(w - 100) < 0.001)).toHaveLength(1)
  await expect(p.locator('.answer .expression')).toContainText('end − start')
  await expect(p.locator('.claim-quote')).not.toHaveCount(0)
  await p
    .getByRole('button', { name: /Open reference/ })
    .first()
    .click()
  await expect(p.locator('.highlighted')).toContainText('Record')
  await expect(p.locator('.highlighted .cited-value')).toContainText(
    'Alphabet · R&D FY2020 — $27,573,000,000 (27,573 USD millions)',
  )
  await expect(p.locator('.highlighted')).toContainText('39500,31562,27573')
  await p.keyboard.press('Escape')
  const dl = p.waitForEvent('download')
  await button(p, 'Report').click()
  const file = await dl
  expect(await readFile(await file.path(), 'utf8')).toContain('https://www.sec.gov/')
  await p.locator('.challenge-links .item').first().click()
  await expect(p.locator('.scope-bar')).toContainText('withheld')
  await expect(p.locator('.inspector')).toContainText('Investigation history · 2', { timeout: 40000 })
  await p.reload()
  await expect(p.locator('.inspector')).toContainText('Investigation history · 2')
  await run(p, 'Compare Microsoft and Apple revenue growth from FY2021 to FY2024')
  await expect(p.locator('.answer')).toContainText('Microsoft')
  await expect(p.locator('.answer')).toContainText('Apple')
})
test('Reversible assumption, conflict, witness cut and side-by-side time comparison', async ({
  page: p,
}) => {
  await p.goto('/#/finance/stress')
  await p.getByText('Test an assumption', { exact: true }).click()
  await p.getByLabel('Observed field').selectOption('f:r&d fy2026')
  await p.getByRole('spinbutton').fill('34550000000')
  await button(p, 'Substitute').click()
  await expect(p.locator('.impact strong')).toHaveText('No')
  await button(p, 'Dispute').click()
  await expect(p.locator('.impact strong')).toHaveText('In dispute')
  await button(p, 'Restore all').click()
  await expect(p.locator('.impact strong')).toHaveText('Yes')
  await p.getByText('Find critical evidence', { exact: true }).click()
  await p.locator('.experiment .item').first().click()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await button(p, 'Restore all').click()
  await p.getByRole('link', { name: 'Time machine' }).click()
  await p.getByText('Compare two dates').click()
  await p.getByLabel('Comparison cutoff').fill('2026-11-02')
  await expect(p.locator('.time-pair b')).toHaveText(['Unknown', 'Yes'])
  await button(p, 'Swap cutoffs').click()
  await expect(p.locator('.time-pair b')).toHaveText(['Yes', 'Unknown'])
})
test('Team simulation reprioritizes a real handover, not a static label', async ({ page: p }) => {
  await p.goto('/#/network/stress')
  await button(p, 'Staff loss').click()
  await button(p, 'Data systems').click()
  await expect(p.locator('.handoff-panel').first()).toContainText('Harbor migration')
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  for (let i = 0; i < 4; i++)
    await p
      .getByRole('button', { name: /Hand over$/ })
      .first()
      .click()
  await expect(p.locator('.impact strong')).toHaveText('Yes')
  await p.getByRole('button', { name: /Undo/ }).first().click()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await button(p, 'Restore all').click()
  await expect(p.locator('.impact strong')).toHaveText('Yes')
})
test('NLI: compare opposing accounts on device, open citation, no external requests', async ({
  page: p,
}) => {
  test.setTimeout(150000)
  const network: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:14311/')) network.push(r.url())
  })
  await p.goto('/#/network/sources')
  await button(p, 'Conflicts').click()
  await expect(p.locator('.conflict-lab')).toContainText('Harbor migration · Approved')
  await p.getByLabel('Claim to check').fill('The Harbor release was approved for deployment.')
  await button(p, 'Check claim').click()
  await expect(p.locator('.conflict-lab [data-verdict]').first()).toBeVisible({ timeout: 110000 })
  const rows = await p.locator('.conflict-lab .excerpt').allTextContents()
  console.log('NLI', rows)
  expect(rows.some((s) => s.includes('Possible conflict') && s.includes('rejected'))).toBeTruthy()
  expect(rows.some((s) => s.includes('Possible support') && s.includes('approved'))).toBeTruthy()
  await p.locator('.conflict-lab .excerpt').first().click()
  await expect(p.locator('dialog .highlighted')).toBeVisible()
  await p.keyboard.press('Escape')
  await button(p, 'Save as hypothesis').click()
  await expect(p.locator('.answer')).toContainText('possible conflicts')
  await p.reload()
  await expect(p.locator('.answer')).toContainText('Possible support')
  await expect(p.locator('.answer')).toContainText('Possible conflict')
  await button(p, 'Recheck hypothesis').click()
  await expect(p.getByLabel('Claim to check')).toHaveValue(
    'The Harbor release was approved for deployment.',
  )
  expect(network).toEqual([])
})
test('Archive export and validated recovery load a separate project after reload', async ({ page: p }) => {
  await p.goto('/#/finance')
  await p.getByRole('button', { name: /Project menu:/ }).click()
  const dl = p.waitForEvent('download')
  await button(p, 'Export project as JSON').click()
  const target = await (await dl).path()
  await p.getByText('Restore archive as a copy').click()
  await p.getByLabel('Select archive').setInputFiles(target)
  await button(p, 'Create restored copy').click()
  await expect(p.locator('h1')).toContainText('Restored')
  await p.reload()
  await expect(p.locator('h1')).toContainText('Restored')
  await expect(p.locator('.finding .result')).toHaveText('Yes')
})
test('An interrupted question survives a browser reload, respects pinned evidence and clears only on commit', async ({
  page: p,
}) => {
  test.setTimeout(100000)
  let release: () => void
  const stop = new Promise<void>((ok) => {
    release = ok
  })
  await p.route('**/model_quantized.onnx', async (r) => {
    await stop
    await r.abort().catch(() => {})
  })
  await p.goto('/#/portfolio/investigate')
  const q = 'Compare Apple and Microsoft revenue growth from 2020 to 2025'
  await p.getByLabel('Investigation question').fill(q)
  const request = p.waitForRequest('**/model_quantized.onnx')
  await button(p, 'Run investigation').click()
  await request
  await p.reload()
  await expect(p.locator('.resume-job')).toContainText(q)
  release!()
  await p.unroute('**/model_quantized.onnx')
  await button(p, 'Resume').click()
  await expect(p.locator('.answer')).toContainText('Apple', { timeout: 40000 })
  await expect(p.locator('.scope-bar')).toContainText('Frozen archive')
  await p.reload()
  await expect(p.locator('.inspector')).toContainText('Investigation history · 1')
  await expect(p.locator('.resume-job')).toHaveCount(0)
})

test('The library opens the investigation from both entrances, with the same question and visible scope', async ({
  page: p,
}) => {
  await p.goto('/')
  const question = 'Which companies grew R&D faster than revenue from 2020 to 2025, and why?'
  for (const sel of ['.home-row.highlight', '.inquire']) {
    await p.locator(sel).first().click()
    await expect(p).toHaveURL(/#\/portfolio\/investigate$/)
    await expect(p.getByLabel('Investigation question')).toHaveValue(question)
    await p.locator('.mark').click()
  }
  await p.goto('/#/portfolio/stress')
  await expect(p.locator('.impact')).toContainText('Testing: Apple')
})
test('Comparison explains a withdrawal on only one side of a disclosure without silently clearing it', async ({
  page: p,
}) => {
  await p.goto('/#/finance/stress')
  await p.getByRole('checkbox', { name: /FY2026/ }).check()
  await p.getByRole('link', { name: 'Time machine' }).click()
  await p.getByText('Compare two dates').click()
  await p.getByLabel('Comparison cutoff').fill('2026-11-02')
  const pair = p.locator('.time-pair')
  await expect(pair.locator('b')).toHaveText(['Unknown', 'Unknown'])
  await expect(pair.locator('div').first()).toContainText('Not yet disclosed')
  await expect(pair.locator('div').last()).toContainText('Evidence withheld')
  await expect(p.locator('.paired-note')).toContainText('1 source withheld on both dates.')
  await button(p, 'Restore withheld sources').click()
  await expect(pair.locator('b')).toHaveText(['Unknown', 'Yes'])
  await expect(p.locator('.paired-note')).toHaveCount(0)
})
