// A recruiter can edit the raw CSV, change the entities or remove a source.
// Exercise the application only through its public UI, in fresh browser storage.
import { chromium, expect } from '@playwright/test'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const base = process.env.BASE || 'http://127.0.0.1:4379/'
const dir = 'work/launch/control'
await mkdir(dir, { recursive: true })
const original = await readFile('research/chain.atlas.json', 'utf8')
const question = 'What was the FY2025 revenue of the ultimate parent of Cinderbay?'
const raw = original
  .replaceAll('Tideglass', 'Cinderbay')
  .replaceAll('Meridian Freight', 'Seabrook Logistics')
  .replaceAll('Dunlin Ports', 'Heron Ports')
  .replaceAll('Skerry Holdings', 'Linden Holdings')
  .replaceAll('Meridian', 'Seabrook')
  .replaceAll('Dunlin', 'Heron')
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({
  viewport: { width: 1440, height: 926 },
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
  locale: 'en-US',
})
const result = { question, version: browser.version(), runs: [], errors: [], remote: [] }
p.on('pageerror', (e) => result.errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin)
    result.remote.push(new URL(r.url()).hostname)
})
const b = (name) => p.getByRole('button', { name, exact: true })
const capture = async (name) => p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
try {
  // In one context, two complete projects with different amounts, then a
  // third with no root declaration. The preceding answers must not leak.
  for (const [name, value, omit] of [
    ['A', 673, false],
    ['B', 926, false],
    ['C', 926, true],
  ]) {
    const collection = JSON.parse(raw.replace('Revenue,418,355', 'Revenue,' + value + ',355'))
    if (omit) collection.sources = collection.sources.filter((x) => x.title !== 'Group structure')
    collection.sources.reverse()
    const data = Buffer.from(JSON.stringify(collection, null, 2) + '\n')
    const file = 'Cinderbay-' + name + '.atlas.json'
    await writeFile(dir + '/' + file, data)
    await p.goto(base)
    await b('New project').click()
    await p.getByLabel('Project name').fill('Synthetic control ' + name)
    await b('Create & add source').click()
    await p
      .getByLabel('Choose source file')
      .setInputFiles({ name: file, mimeType: 'application/json', buffer: data })
    await expect(p.getByRole('dialog')).toContainText(collection.sources.length + ' sources ready')
    await b('Add collection').click()
    await p.getByRole('link', { name: 'Investigate' }).click()
    await p.getByLabel('Investigation question').fill(question)
    await b('Run investigation').click()
    const answer = p.locator('.answer')
    const expected = omit ? 'Unknown' : 'Linden Holdings · Revenue · FY2025: USD ' + value + ',000,000'
    await expect(answer).toContainText(expected, { timeout: 35000 })
    const text = await answer.innerText()
    assert.ok(!text.includes('418,000,000'))
    if (name !== 'A') assert.ok(!text.includes('673,000,000'))
    if (omit) assert.ok(!text.includes('926,000,000'))
    const citations = await answer.locator('.ownership-path li').count()
    assert.equal(citations, omit ? 0 : 5)
    const run = {
      file,
      sha256: createHash('sha256').update(data).digest('hex'),
      expected,
      citations,
      answer: text.slice(0, 570),
    }
    result.runs.push(run)
    await capture(name)
    if (!omit) {
      await b('Explore evidence').click()
      for (let k = 0; k < 4; k++) await p.keyboard.press('ArrowRight')
      await expect(p.locator('dialog .proof-quote')).toContainText('Revenue,' + value + ',355')
      await b('Open source').click()
      const row = p.locator('dialog .highlighted').first()
      await expect(row).toContainText('Revenue,' + value + ',355')
      run.row = await row.innerText()
      await p.keyboard.press('Escape')
    } else await expect(b('Explore evidence')).toHaveCount(0)
    console.log(name, expected, citations)
  }
  await p.goto(base + '#/tideglass/investigate')
  await b('Run investigation').click()
  await expect(p.locator('.answer')).toContainText('418,000,000', { timeout: 35000 })
  result.original = (await p.locator('.answer h3[aria-live]').innerText()).replace(/\s+/g, ' ')
  assert.equal(result.original, 'Skerry Holdings · Revenue · FY2025: USD 418,000,000')
  await p.goto(base + '#/finance')
  await p.locator('.space-stage.trace[data-ready]').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await p.mouse.move(3, 3)
  const labels = p.locator('.spatial .node-caption')
  await expect(labels).toHaveCount(9)
  result.captionPaint = await labels.evaluateAll((els) =>
    Array.from(new Set(els.map((e) => getComputedStyle(e).backgroundColor))),
  )
  assert.deepEqual(result.captionPaint, ['rgb(249, 251, 250)'])
  await capture('focus')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.remote, [])
  await writeFile(dir + '/control.json', JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser.close()
}
