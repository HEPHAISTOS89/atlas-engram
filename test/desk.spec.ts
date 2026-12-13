import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const link = (p: Page, name: string) => p.getByRole('link', { name, exact: true })
const modal = (p: Page, name: string) => p.getByRole('dialog').getByRole('button', { name, exact: true })
async function newProject(p: Page, title = 'Test archive', add = true) {
  await p.goto('/')
  await button(p, 'New project').click()
  await p.getByLabel('Project name').fill(title)
  await button(p, add ? 'Create & add source' : 'Create empty').click()
  if (add) await expect(p.getByRole('dialog', { name: 'Add a source' })).toBeVisible()
}
async function addNote(p: Page, title: string, text: string) {
  await p.locator('#note').fill(text)
  await p.getByLabel('Source title').fill(title)
  await modal(p, 'Add source').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
}
const run = async (p: Page, query?: string) => {
  if (query) await p.getByLabel('Investigation question').fill(query)
  await button(p, 'Run investigation').click()
  await expect(p.locator('.activity')).toContainText('Historian', { timeout: 40000 })
  for (const stage of [
    'Semantic scout',
    'Planner',
    'Archivist',
    'Indexer',
    'Retriever',
    'Calculator',
    'Verifier',
    'Skeptic',
  ]) {
    await expect(p.locator('.activity')).toContainText(stage)
  }
}
async function overflow(p: Page) {
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(1)
}

test('Home and all four maps: navigation, orbit, source reader and keyboard search', async ({
  page: p,
}) => {
  await p.goto('/')
  await expect(p.locator('.home-row')).toHaveCount(6)
  await p.locator('canvas').focus()
  await p.keyboard.press('ArrowRight')
  for (const [i, title] of [
    'Apple’s R&D bet',
    'The Aurora trials',
    'TypeScript in Node.js',
    'The Meridian grant',
  ].entries()) {
    await p.locator('.home-row').filter({ hasText: title }).click()
    await expect(p.locator('h1')).toHaveText(title)
    await expect(p.locator('.finding .result')).toHaveText(i === 2 ? '491 days' : 'Yes')
    await expect(p.locator('.map-node.core')).toBeVisible()
    await button(p, 'Whole graph').click()
    const first = p.locator('.orrery g').first()
    await first.focus()
    await p.keyboard.press('Enter')
    await expect(p.locator('.orrery')).toHaveCount(0)
    await button(p, 'Read source').click()
    await expect(p.locator('.raw-text')).toBeVisible()
    await p.keyboard.press('Escape')
    await button(p, 'Previous point').click()
    await p.keyboard.press('Control+k')
    await expect(p.getByRole('dialog', { name: 'Find a point' })).toBeVisible()
    await p.keyboard.press('Escape')
    await overflow(p)
    await link(p, 'Tracefold home').click()
  }
})

test('Remove, cascade, restore, simulate staff loss and inspect the original citation', async ({
  page: p,
}) => {
  await p.goto('/#/finance')
  await p.locator('.excerpt').first().click()
  await expect(p.locator('.highlighted')).toContainText('45,765,000,000')
  await expect(p.getByRole('link', { name: 'Open original record' })).toHaveAttribute(
    'href',
    /^https:\/\/www.sec.gov\//,
  )
  await button(p, 'Close').click()
  await button(p, 'Break the conclusion').click()
  await p.getByRole('checkbox', { name: /Apple 10-K · FY2026/ }).check()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await expect(p.locator('.map-node.lost')).toHaveCount(6)
  await expect(p.locator('.impact')).toContainText('46 of 56 findings retained')
  await button(p, 'Restore all').click()
  await expect(p.locator('.impact strong')).toHaveText('Yes')
  await button(p, 'Staff loss').click()
  await p.getByRole('checkbox', { name: /Leah Park/ }).check()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await button(p, 'Restore all').click()
  await expect(p.locator('.impact strong')).toHaveText('Yes')
  await button(p, 'Zoom in').click()
  await expect(button(p, '125%')).toBeVisible()
  await button(p, 'Fit map').click()
  await expect(button(p, '100%')).toBeVisible()
})

test('Known vs valid date, persisted snapshot and arrival of a correction', async ({ page: p }) => {
  await p.goto('/#/lab/time')
  await p.getByLabel('Known by', { exact: true }).fill('2025-03-21')
  await expect(p.locator('.map-node.core')).toContainText('No')
  await p.getByLabel('Valid on', { exact: true }).fill('2025-03-19')
  await expect(p.locator('.map-node.core')).toContainText('Unknown')
  await p.getByLabel('Valid on', { exact: true }).fill('2025-03-20')
  await button(p, 'Save snapshot').click()
  await p.getByLabel('Snapshot name').fill('Before correction')
  await modal(p, 'Save snapshot').click()
  await p.getByLabel('Known by', { exact: true }).fill('2025-04-03')
  await expect(p.locator('.map-node.core')).toContainText('Yes')
  await p.reload()
  await p.getByRole('button', { name: /Before correction/ }).click()
  await expect(p.locator('.scope-bar')).toContainText('Frozen')
  await expect(p.locator('.map-node.core')).toContainText('No')
  await button(p, 'Leave snapshot').click()
  await expect(p.locator('.map-node.core')).toContainText('Yes')
  await link(p, 'Sources').click()
  await p.getByRole('button', { name: /Findings/ }).click()
  await p.getByLabel('Finding status').selectOption('Conflict')
  await p.getByRole('button', { name: /Chamber temperature/ }).click()
  await expect(p.locator('.inspector .excerpt')).toHaveCount(2)
})

test('Personal inputs, formula, archive invalidation, historical run preservation and deletion', async ({
  page: p,
}) => {
  await newProject(p)
  await addNote(p, 'Budget memo', 'Budget: 500 USD\nRent: 200 USD')
  await button(p, 'New formula').click()
  await p.getByLabel('Finding name').fill('Room to spend')
  await p.getByLabel('Input A').selectOption('f:budget')
  await p.getByLabel('Input B').selectOption('f:rent')
  await button(p, 'Save formula').click()
  await expect(p.locator('.finding .result')).toHaveText('$300')
  await link(p, 'Investigate').click()
  await run(p, 'Room to spend')
  await expect(p.locator('.answer')).toContainText('$300')
  const file = p.waitForEvent('download')
  await button(p, 'Report').click()
  const report = readFileSync(await (await file).path(), 'utf8')
  expect(report).toContain('Budget memo')
  expect(report).toContain('Rent: 200 USD')
  await button(p, 'Add source').click()
  await addNote(p, 'Second memo', 'Budget: 750 USD')
  await link(p, 'Investigate').click()
  await expect(p.locator('.reading')).toContainText('Invalidated')
  await button(p, 'Restore run context').click()
  await expect(p.locator('.answer')).toContainText('$300')
  await button(p, 'Reset view').click()
  await run(p, 'Room to spend')
  await expect(p.locator('.answer .state')).toContainText('Conflict')
  await p.reload()
  await expect(p.locator('.answer .state')).toContainText('Conflict')
  await p.getByRole('button', { name: /Project menu/ }).click()
  await button(p, 'Delete this project').click()
  await button(p, 'Confirm removal').click()
  await expect(p.locator('.home-row')).toHaveCount(6)
  await p.reload()
  await p.getByRole('button', { name: /My projects/ }).click()
  await expect(p.locator('.project-row')).toHaveCount(0)
  await expect(p.getByText('Start with one source.')).toBeVisible()
})

test('Collection, real MiniLM worker, changed-scope guard and offline network boundary', async ({
  page: p,
}) => {
  const requests: string[] = []
  p.on('request', (req) => requests.push(req.url()))
  await newProject(p, 'Airline')
  await button(p, 'Try Alaska Air 10-K records').click()
  await modal(p, 'Add collection').click()
  await link(p, 'Investigate').click()
  await run(p)
  await expect(p.locator('.answer')).toContainText('68.0851%')
  await expect(p.locator('.answer .excerpt')).toHaveCount(2)
  await button(p, 'Find related').click()
  await expect(p.locator('.related .item').first()).toContainText('Cosine similarity', { timeout: 30000 })
  await link(p, 'Time machine').click()
  await p.getByLabel('Known by', { exact: true }).fill('2025-02-13')
  await link(p, 'Investigate').click()
  await expect(p.locator('.answer')).toHaveCount(0)
  await run(p)
  await expect(p.locator('.answer .state')).toHaveText('Unknown')
  await expect(p.locator('.answer')).not.toContainText('395000000')
  expect(
    requests.filter((url) => !url.startsWith('http://127.0.0.1:14311/') && !url.startsWith('blob:')),
  ).toEqual([])
})

// An original one-page, byte-addressed PDF. The parser must extract the field;
// simply accepting the file extension cannot satisfy this test.
function pdf(text: string) {
  const content = 'BT /F1 14 Tf 60 700 Td (' + text + ') Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
  ]
  let data = '%PDF-1.4\n'
  const offsets = objects.map((str, i) => {
    const at = data.length
    data += i + 1 + ' 0 obj\n' + str + '\nendobj\n'
    return at
  })
  const start = data.length
  data +=
    'xref\n0 6\n0000000000 65535 f \n' +
    offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  return Buffer.from(data + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF')
}
test('Valid PDF and CSV bytes, malformed CSV failure and safe rendering of untrusted text', async ({
  page: p,
}) => {
  await newProject(p, 'Meter')
  const file = p.getByLabel('Choose source file')
  await file.setInputFiles({
    name: 'broken.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('metric,value\nBad'),
  })
  await expect(p.getByRole('alert')).toBeVisible()
  await file.setInputFiles({ name: 'meter.pdf', mimeType: 'application/pdf', buffer: pdf('Current: 40 W') })
  await expect(p.getByText('1 extracted entry', { exact: false })).toBeVisible()
  await modal(p, 'Add source').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await button(p, 'Add source').click()
  await file.setInputFiles({
    name: 'baseline.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('metric,value,unit\nBaseline,10,W'),
  })
  await modal(p, 'Add source').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await link(p, 'Investigate').click()
  await run(p, 'Current minus Baseline')
  await expect(p.locator('.answer')).toContainText('Result: 30 W')
  await expect(p.locator('.answer')).toContainText('Page 1')
  await button(p, 'Add source').click()
  await addNote(p, 'Safe text', 'Owner: <img onerror=alert(1) src=bad>')
  await button(p, 'Read source').click()
  await expect(p.locator('.raw-text')).toContainText('<img onerror=')
  await expect(p.locator('.reader img')).toHaveCount(0)
})

test('Optimistic concurrency prevents stale writes in a second tab', async ({ page: p, context }) => {
  await newProject(p, 'Two tabs', false)
  await expect(button(p, 'Add first source')).toBeVisible()
  const b = await context.newPage()
  await b.goto(p.url())
  await button(b, 'Add first source').click()
  await button(p, 'Add first source').click()
  await addNote(p, 'Original', 'North: 15')
  await b.locator('#note').fill('South: 12')
  await modal(b, 'Add source').click()
  await expect(b.getByRole('alert')).toContainText('second tab')
  await b.reload()
  await expect(b.locator('.finding')).toContainText('Original')
  await b.close()
})

test('Phone: navigable controls, no document overflow, recovery and user input', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 812 })
  await p.goto('/#/university')
  for (const name of ['Evidence map', 'Sources', 'Investigate', 'Time machine', 'Stress tests']) {
    await link(p, name).click()
    await expect(link(p, name)).toHaveAttribute('aria-current', 'page')
    await overflow(p)
  }
  await p.getByRole('checkbox', { name: /Meridian award/ }).check()
  await expect(p.locator('.impact strong')).toHaveText('Unknown')
  await button(p, 'Restore all').click()
  await link(p, 'Tracefold home').click()
  await newProject(p, 'Mobile')
  await overflow(p)
  await addNote(p, 'North', 'Delta: 35 W')
  await link(p, 'Investigate').click()
  await run(p, 'Delta')
  await expect(p.locator('.answer')).toContainText('35 W')
  await overflow(p)
})

test('Fresh prose: answer offsets, original passage and persistence; deterministic fallback after model loss', async ({
  page: p,
}) => {
  test.setTimeout(130000)
  await newProject(p, 'Unexpected record')
  await addNote(
    p,
    'Field record',
    'The first Northern Archive convention took place in Lisbon. The volunteers gathered to discuss translation.',
  )
  await link(p, 'Investigate').click()
  await run(p, 'Which city hosted the first Northern Archive convention?')
  await expect(p.locator('.proposal strong').first()).toHaveText('Lisbon', { timeout: 30000 })
  await p.locator('.proposal button').first().click()
  await expect(p.locator('.highlighted')).toContainText('Lisbon')
  await p.keyboard.press('Escape')
  await p.reload()
  await expect(p.locator('.proposal')).toContainText('Lisbon')
  await p.route('**/reader-int8.onnx', (r) => r.abort())
  await p.route('**/model_quantized.onnx', (r) => r.abort())
  await run(p, 'Where did the Northern Archive convention take place?')
  await expect(p.locator('.activity')).toContainText('reader unavailable', { timeout: 30000 })
  await expect(p.locator('.activity')).toContainText('Retried using the sparse index.')
  await expect(p.locator('.answer')).toContainText('Lisbon')
  await expect(p.locator('.answer .state')).toContainText('Matches')
  await expect(p.locator('.proposal')).toHaveCount(0)
})
test('HTML news rails cannot become evidence; the imported statement keeps its physical locator', async ({
  page: p,
}) => {
  await newProject(p, 'Issuer timelines')
  const file = p.getByLabel('Choose source file')
  const input = (text: string) =>
    file.setInputFiles({ name: 'issuer.html', mimeType: 'text/html', buffer: Buffer.from(text) })
  await input('<main>Division A</main><main>Division B</main>')
  await expect(p.getByRole('alert')).toContainText('Multiple main sections')
  await input(
    '<header>Widgets: 999</header><main><h1>Disclosures</h1><aside><p>Read more</p><ul><li><a href="/not-loaded">Widgets: 717</a></li></ul></aside><p>Widgets: 350</p></main><section>Widgets: 480</section>',
  )
  await modal(p, 'Add source').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await link(p, 'Investigate').click()
  await run(p, 'Widgets')
  const a = p.locator('.answer')
  await expect(a).toContainText('Widgets: 350')
  await expect(a).toContainText('Line 5')
  await expect(a).not.toContainText(/999|717|480/)
  await p.reload()
  await expect(a).toContainText('Widgets: 350')
  await expect(a).toContainText('Line 5')
})
