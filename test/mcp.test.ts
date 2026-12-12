import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomInt, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readResearch, ask } from '../mcp/client.ts'
import { cleared } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
const folder = () => mkdtempSync(join(tmpdir(), 'atlas-mcp-'))
const file = 'public/research/held-out.atlas.json'

test('MCP · established sector: Apple 10-K series, source reconstruction, arithmetic', async (t) => {
  const dir = folder()
  t.after(() => rmSync(dir, { recursive: true }))
  const input = join(dir, 'first.json')
  const rows = JSON.parse(readFileSync('research/apple.json', 'utf8')) as Array<{
    accession: string
    revenue: number
    netIncome: number
    end: string
    filed: string
    fiscalYear: number
  }>
  writeFileSync(
    input,
    JSON.stringify({
      sources: rows.map((x) => ({
        title: x.accession,
        known: x.filed,
        valid: x.end,
        text:
          'Revenue ' +
          x.fiscalYear +
          ': ' +
          x.revenue +
          ' USD\nNet income ' +
          x.fiscalYear +
          ': ' +
          x.netIncome +
          ' USD',
      })),
    }),
  )
  const { project, pages, collection } = await readResearch(input)
  assert.deepEqual(project.docs, parseCollection(collection))
  assert.equal(pages, Math.ceil(rows.length / 3))
  const result = ask(project, 'Difference between Revenue 2024 and Revenue 2023')
  assert.equal(result.status, 'Derived')
  assert.match(result.answer, /\$7,750,000,000/)
  assert.equal(result.citations.length, 2)
  assert.ok(result.citations.every((c) => c.locator === 'Line 1'))
})
test('MCP · aviation, no engine changes: calculate, trace both excerpts, rewind, withdraw', async () => {
  const { project, revision, pages } = await readResearch(file)
  assert.match(revision, /^[a-f0-9]{64}$/)
  assert.equal(pages, 2)
  const question = 'Net income growth from 2023 to 2024'
  const r = ask(project, question)
  assert.equal(r.status, 'Derived')
  assert.match(r.answer, /68\.0851%/)
  assert.deepEqual(r.citations.map((x) => x.quote).sort(), [
    'Net income 2023: 235000000 USD',
    'Net income 2024: 395000000 USD',
  ])
  for (const c of r.citations) {
    assert.equal(c.locator, 'Line 1')
    assert.ok(c.url?.startsWith('https://www.sec.gov/Archives/edgar/data/766421/'))
  }
  for (const scope of [
    { ...cleared(), known: '2025-02-13' },
    { ...cleared(), excluded: [project.docs[3].id] },
  ]) {
    const partial = ask(project, question, scope)
    assert.equal(partial.status, 'Unknown')
    assert.ok(!partial.citations.some((x) => x.quote.includes('395000000')))
  }
})
test('MCP · unseen labels and facts generated at runtime, then inject a disagreement', async (t) => {
  const dir = folder()
  t.after(() => rmSync(dir, { recursive: true }))
  const input = join(dir, 'second.json')
  const label = 'Units ' + randomBytes(6).toString('hex'),
    a = randomInt(100, 900),
    b = randomInt(1, 99)
  const row = (text: string) => ({
    title: 'Warehouse count',
    valid: '2023-05-01',
    known: '2023-05-01',
    text,
  })
  const sources = [row(label + ' east: ' + a), row(label + ' west: ' + b)]
  writeFileSync(input, JSON.stringify({ sources }))
  const q = 'Sum of ' + label + ' east and ' + label + ' west'
  const first = ask((await readResearch(input)).project, q)
  assert.equal(first.answer, 'Result: ' + (a + b))
  sources.push(row(label + ' east: ' + (a - 1)))
  writeFileSync(input, JSON.stringify({ sources }))
  const { project } = await readResearch(input)
  assert.equal(ask(project, label + ' east').status, 'Conflict')
  assert.notEqual(ask(project, q).status, 'Derived')
})
test('MCP · no ingestion if any page is malformed or refers to an unsafe link', async (t) => {
  const dir = folder()
  t.after(() => rmSync(dir, { recursive: true }))
  const malformed = JSON.parse(readFileSync(file, 'utf8'))
  malformed.sources[4].url = 'file:///not-a-source'
  const input = join(dir, 'bad.json')
  writeFileSync(input, JSON.stringify(malformed))
  await assert.rejects(readResearch(input), /Source 5: Only HTTPS/)
})
